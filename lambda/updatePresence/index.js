const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const ATTENDEES_TABLE = process.env.ATTENDEES_TABLE_NAME || 'QuizRoomAttendees';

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
    const roomId = event.pathParameters && event.pathParameters.roomId;
    if (!roomId) return resp(400, { error: 'Missing roomId in path' }, headers);

    const claims = (event.requestContext && event.requestContext.authorizer && (event.requestContext.authorizer.claims || event.requestContext.authorizer.jwt && event.requestContext.authorizer.jwt.claims)) || {};
    const userId = claims.sub || claims.username || claims['cognito:username'];
  if (!userId) return resp(401, { error: 'Unauthorized: missing user identity' }, headers);

    const name = claims.name || null;
    const email = claims.email || null;
    const username = claims['cognito:username'] || claims.username || null;

    const now = Date.now();

    // Upsert attendee presence heartbeat
    await ddb.update({
      TableName: ATTENDEES_TABLE,
      Key: { roomId, userId },
      UpdateExpression: 'SET lastSeenAt = :now, #nm = if_not_exists(#nm, :name), email = if_not_exists(email, :email), username = if_not_exists(username, :username)',
      ExpressionAttributeNames: { '#nm': 'name' },
      ExpressionAttributeValues: {
        ':now': now,
        ':name': name,
        ':email': email,
        ':username': username
      },
      ReturnValues: 'NONE'
    }).promise();

    return resp(200, { message: 'presence updated', roomId, userId, lastSeenAt: now }, headers);
  } catch (err) {
    console.error('updatePresence error:', err);
    return resp(500, { error: 'Failed to update presence', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
