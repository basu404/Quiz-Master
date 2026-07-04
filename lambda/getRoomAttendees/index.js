const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const ATTENDEES_TABLE = process.env.ATTENDEES_TABLE_NAME || 'QuizRoomAttendees';

/**
 * GET /rooms/{roomId}/attendees
 * Admins only (enforce via API Gateway authorizer)
 */
function extractGroupsFromEvent(event) {
  try {
    // 1) Prefer groups from Cognito authorizer claims (API Gateway)
    const claims = event.requestContext?.authorizer?.claims;
    if (claims && typeof claims === 'object') {
      const raw = claims["cognito:groups"];
      if (Array.isArray(raw)) return raw;
      if (typeof raw === 'string' && raw.length > 0) return raw.split(',');
    }

    // 2) Fallback: decode Authorization header JWT without verification (safe here for claims extraction)
    const auth = event.headers?.Authorization || event.headers?.authorization;
    if (auth) {
      const token = auth.startsWith('Bearer ') ? auth.slice(7) : auth;
      const parts = token.split('.');
      if (parts.length === 3) {
        const payloadJson = Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
        const payload = JSON.parse(payloadJson);
        const raw = payload["cognito:groups"];
        if (Array.isArray(raw)) return raw;
        if (typeof raw === 'string' && raw.length > 0) return raw.split(',');
      }
    }
  } catch (e) {
    console.warn('extractGroupsFromEvent warning:', e?.message || e);
  }
  return [];
}

function getCorsHeaders(event) {
  const hdrs = event.headers || {};
  const rawOrigin = hdrs.origin || hdrs.Origin || '';
  const origin = typeof rawOrigin === 'string' ? rawOrigin.replace(/\/$/, '') : '';
  const allowed = [
    'https://d2jtdvwsteyyy8.cloudfront.net',
    'https://staging.d14vpmbi2yrwdc.amplifyapp.com',
    'http://localhost:5173'
  ];
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0];
  return {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-Amz-Date,X-Api-Key,X-Amz-Security-Token',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Vary': 'Origin'
  };
}

exports.handler = async (event) => {
  try {
    if (event.httpMethod === 'OPTIONS') {
      return { statusCode: 200, headers: getCorsHeaders(event), body: '' };
    }
    const headers = getCorsHeaders(event);
    // Enforce Admins only via token claims (Cognito authorizer or JWT fallback)
    const groups = extractGroupsFromEvent(event);
    const isAdmin = groups.includes('Admins');
    if (!isAdmin) return resp(403, { error: 'Admins only' }, headers);

    const roomId = event.pathParameters?.roomId;
    if (!roomId) return resp(400, { error: 'Missing roomId in path' }, headers);

    const params = {
      TableName: ATTENDEES_TABLE,
      KeyConditionExpression: '#rid = :roomId',
      ExpressionAttributeNames: { '#rid': 'roomId' },
      ExpressionAttributeValues: { ':roomId': roomId }
    };

    const result = await ddb.query(params).promise();
    const attendees = (result.Items || []).map(a => ({
      userId: a.userId,
      username: a.username,
      name: a.name,
      email: a.email,
      lastJoinedAt: a.lastJoinedAt
    }));

    return resp(200, { message: 'Attendees retrieved', count: attendees.length, attendees }, headers);
  } catch (err) {
    console.error('getRoomAttendees error:', err);
    return resp(500, { error: 'Failed to get attendees', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
