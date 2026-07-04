const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const TABLE = process.env.ROOM_QUESTIONS_TABLE_NAME || 'QuizRoomQuestions';
const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';

function extractGroupsFromEvent(event) {
  try {
    const claims = event.requestContext?.authorizer?.claims;
    if (claims && typeof claims === 'object') {
      const raw = claims["cognito:groups"];
      if (Array.isArray(raw)) return raw;
      if (typeof raw === 'string' && raw.length > 0) return raw.split(',');
    }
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
  } catch {}
  return [];
}

/**
 * GET /rooms/{roomId}/questions
 */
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
  console.log('Event:', JSON.stringify(event));

  try {
    if (event.httpMethod === 'OPTIONS') {
      return { statusCode: 200, headers: getCorsHeaders(event), body: '' };
    }
    const headers = getCorsHeaders(event);
    const roomId = event.pathParameters?.roomId;
    if (!roomId) return resp(400, { error: 'Missing roomId in path' }, headers);

    // Gate by room start status for non-admins
    const roomRes = await ddb.get({ TableName: ROOMS_TABLE, Key: { roomId } }).promise();
    const room = roomRes.Item;
    if (!room) return resp(404, { error: 'Room not found' }, headers);
    const isAdmin = extractGroupsFromEvent(event).includes('Admins');
    if (!room.quizStarted && !isAdmin) {
      return resp(403, { error: 'Quiz not started' }, headers);
    }

    const params = {
      TableName: TABLE,
      KeyConditionExpression: '#rid = :roomId',
      ExpressionAttributeNames: { '#rid': 'roomId' },
      ExpressionAttributeValues: { ':roomId': roomId }
    };

    const result = await ddb.query(params).promise();
    const items = result.Items || [];

    // sort by questionId to keep it stable
    items.sort((a, b) => String(a.questionId).localeCompare(String(b.questionId)));

    return resp(200, { message: 'Questions retrieved', count: items.length, questions: items }, headers);
  } catch (err) {
    console.error('getRoomQuestions error:', err);
    return resp(500, { error: 'Failed to get questions', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
