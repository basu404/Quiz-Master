const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const TABLE = process.env.ROOM_QUESTIONS_TABLE_NAME || 'QuizRoomQuestions';

/**
 * POST /rooms/{roomId}/questions
 * Body: { questionId, questionText, options:[], correctAnswer, marks }
 * Admins only (enforce via API Gateway authorizer and optionally in code)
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

    const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    const { questionId, questionText, options, correctAnswer, marks } = body || {};

    if (!questionId || !questionText || !options || !correctAnswer || marks === undefined) {
      return resp(400, { error: 'Missing required fields', required: ['questionId','questionText','options','correctAnswer','marks'] }, headers);
    }

    if (!Array.isArray(options) || options.length < 2) {
      return resp(400, { error: 'options must be an array with at least 2 items' }, headers);
    }
    if (!options.includes(correctAnswer)) {
      return resp(400, { error: 'correctAnswer must be one of the options' }, headers);
    }

    const now = new Date().toISOString();
    const item = {
      roomId,
      questionId,
      questionText,
      options,
      correctAnswer,
      marks: Number(marks),
      createdAt: now,
      updatedAt: now
    };

    const params = {
      TableName: TABLE,
      Item: item,
      ConditionExpression: 'attribute_not_exists(roomId) AND attribute_not_exists(questionId)'
    };

    await ddb.put(params).promise();

    return resp(201, { message: 'Question added to room', question: item }, headers);
  } catch (err) {
    console.error('addRoomQuestion error:', err);
    if (err.code === 'ConditionalCheckFailedException') {
      return resp(409, { error: 'Question with this ID already exists in this room' }, getCorsHeaders(event));
    }
    return resp(500, { error: 'Failed to add question', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
