const AWS = require('aws-sdk');
const crypto = require('crypto');
const ddb = new AWS.DynamoDB.DocumentClient();

const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';
const ATTENDEES_TABLE = process.env.ATTENDEES_TABLE_NAME || 'QuizRoomAttendees';

/**
 * Lambda: Join a room by verifying password
 * Request body:
 * {
 *   "roomId": "room123",
 *   "password": "secret123"
 * }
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
  console.log('Received event:', JSON.stringify(event));

  try {
    if (event.httpMethod === 'OPTIONS') {
      return { statusCode: 200, headers: getCorsHeaders(event), body: '' };
    }
    const headers = getCorsHeaders(event);
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    const { roomId, password } = body || {};

    if (!roomId || !password) {
      return resp(400, { error: 'roomId and password are required' }, headers);
    }

    const getRes = await ddb.get({
      TableName: ROOMS_TABLE,
      Key: { roomId }
    }).promise();

    const room = getRes.Item;
    if (!room) {
      return resp(404, { error: 'Room not found' }, headers);
    }

    const salt = Buffer.from(room.salt, 'hex');
    const derived = crypto.scryptSync(password, salt, 64);
    const ok = crypto.timingSafeEqual(Buffer.from(room.passwordHash, 'hex'), derived);

    if (!ok) {
      return resp(401, { error: 'Invalid room password' }, headers);
    }

    // Record attendee in attendees table (upsert)
    const now = new Date().toISOString();
    const claims = event.requestContext?.authorizer?.claims || {};
    const userId = claims.sub || 'anonymous';
    const username = claims['cognito:username'] || claims['preferred_username'] || claims['username'] || null;
    const name = claims['name'] || null;
    const email = claims['email'] || null;

    await ddb.update({
      TableName: ATTENDEES_TABLE,
      Key: { roomId, userId },
      UpdateExpression: 'SET lastJoinedAt = :now, #u = if_not_exists(#u, :username), #n = if_not_exists(#n, :name), #e = if_not_exists(#e, :email)',
      ExpressionAttributeNames: { '#u': 'username', '#n': 'name', '#e': 'email' },
      ExpressionAttributeValues: { ':now': now, ':username': username, ':name': name, ':email': email }
    }).promise();

    // Minimal join response; frontend can store roomId in local state/session
    return resp(200, {
      message: 'Room join OK',
      room: {
        roomId: room.roomId,
        roomName: room.roomName,
        createdAt: room.createdAt
      }
    }, headers);
  } catch (err) {
    console.error('JoinRoom error:', err);
    return resp(500, { error: 'Failed to join room', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
