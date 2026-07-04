const AWS = require('aws-sdk');
const crypto = require('crypto');
const ddb = new AWS.DynamoDB.DocumentClient();

const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';

/**
 * Lambda: Create a new room (admin only via API Gateway authorizer)
 * Request body:
 * {
 *   "roomId": "room123",
 *   "roomName": "Algebra Quiz",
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
    // Preflight
    if (event.httpMethod === 'OPTIONS') {
      return { statusCode: 200, headers: getCorsHeaders(event), body: '' };
    }

    const headers = getCorsHeaders(event);
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    const { roomId, roomName, password } = body || {};

    if (!roomId || !password) {
      return resp(400, { error: 'roomId and password are required' }, headers);
    }

    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(password, salt, 64); // 64 bytes
    const passwordHash = hash.toString('hex');
    const saltHex = salt.toString('hex');

    const now = new Date().toISOString();

    // Enforce Admins group (requires Cognito User Pool authorizer on API Gateway)
    const groups = getUserGroupsFromEvent(event);
    if (!groups || !groups.includes('Admins')) {
      return resp(403, { error: 'Admins only: you are not authorized to create rooms' }, headers);
    }

    const item = {
      roomId,
      roomName: roomName || roomId,
      passwordHash,
      salt: saltHex,
      createdAt: now,
      updatedAt: now,
      quizStarted: false,
      startedAt: null,
      // Optional: capture admin identity from JWT context
      createdBy: getUserSubFromEvent(event) || 'unknown'
    };

    const params = {
      TableName: ROOMS_TABLE,
      Item: item,
      ConditionExpression: 'attribute_not_exists(roomId)'
    };

    await ddb.put(params).promise();

    // Do not return password details
    const { passwordHash: _, salt: __, ...safe } = item;
    return resp(201, { message: 'Room created', room: safe }, headers);
  } catch (err) {
    console.error('CreateRoom error:', err);

    if (err.code === 'ConditionalCheckFailedException') {
      return resp(409, { error: 'Room with this ID already exists' }, getCorsHeaders(event));
    }

    return resp(500, { error: 'Failed to create room', details: err.message }, getCorsHeaders(event));
  }
};

function getUserSubFromEvent(event) {
  try {
    const claims = event.requestContext?.authorizer?.claims;
    return claims?.sub || null;
  } catch {
    return null;
  }
}

function getUserGroupsFromEvent(event) {
  try {
    const claims = event.requestContext?.authorizer?.claims;
    const raw = claims?.['cognito:groups'] || claims?.['cognito:groups'.toString()];
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    // JWT may provide groups as comma-separated string
    return String(raw).split(',').map(s => s.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
