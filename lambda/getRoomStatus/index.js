const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';

/**
 * GET /rooms/{roomId}/status
 * Authenticated users can call; returns quizStarted + startedAt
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
  try {
    if (event.httpMethod === 'OPTIONS') {
      return { statusCode: 200, headers: getCorsHeaders(event), body: '' };
    }
    const headers = getCorsHeaders(event);
    const roomId = event.pathParameters?.roomId;
    if (!roomId) return resp(400, { error: 'Missing roomId in path' }, headers);

    const res = await ddb.get({ TableName: ROOMS_TABLE, Key: { roomId } }).promise();
    const room = res.Item;
    if (!room) return resp(404, { error: 'Room not found' }, headers);

    return resp(200, {
      message: 'Room status',
      roomId,
      quizStarted: !!room.quizStarted,
      startedAt: room.startedAt || null,
      round: typeof room.round === 'number' ? room.round : 0,
      updatedAt: room.updatedAt || null
    }, headers);
  } catch (err) {
    console.error('getRoomStatus error:', err);
    return resp(500, { error: 'Failed to get room status', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
