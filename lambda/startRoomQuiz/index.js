const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();
const sns = new AWS.SNS({ apiVersion: '2010-03-31' });

const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';
const SNS_TOPIC_ARN = process.env.SNS_TOPIC_ARN || null; // e.g., arn:aws:sns:eu-north-1:123456789012:quiz-room-events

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

    const isAdmin = extractGroupsFromEvent(event).includes('Admins');
    if (!isAdmin) return resp(403, { error: 'Admins only' }, headers);

    const now = new Date().toISOString();

    // Start a NEW round every time this endpoint is called by Admins.
    // - Update startedAt to now (not idempotent on purpose)
    // - Increment round counter (starts from 1)
    const update = await ddb.update({
      TableName: ROOMS_TABLE,
      Key: { roomId },
      UpdateExpression: 'SET quizStarted = :true, startedAt = :now, updatedAt = :now, round = if_not_exists(round, :zero) + :one',
      ExpressionAttributeValues: { ':true': true, ':now': now, ':zero': 0, ':one': 1 },
      ConditionExpression: 'attribute_exists(roomId)',
      ReturnValues: 'ALL_NEW'
    }).promise();

    const { passwordHash, salt, ...safe } = update.Attributes || {};

    // Fire-and-forget SNS notification (if configured)
    if (SNS_TOPIC_ARN) {
      try {
        const msg = {
          event: 'QUIZ_STARTED',
          roomId,
          round: typeof safe.round === 'number' ? safe.round : null,
          startedAt: safe.startedAt || now,
          updatedAt: safe.updatedAt || now
        };
        await sns.publish({
          TopicArn: SNS_TOPIC_ARN,
          Subject: `Quiz started for room ${roomId}`,
          Message: JSON.stringify(msg)
        }).promise();
      } catch (e) {
        console.warn('SNS publish failed (non-fatal):', e.message);
      }
    }
    return resp(200, { message: 'Quiz started', room: safe }, headers);
  } catch (err) {
    if (err.code === 'ConditionalCheckFailedException') {
      return resp(404, { error: 'Room not found' }, getCorsHeaders(event));
    }
    console.error('startRoomQuiz error:', err);
    return resp(500, { error: 'Failed to start quiz', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
