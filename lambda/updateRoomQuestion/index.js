const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const TABLE = process.env.ROOM_QUESTIONS_TABLE_NAME || 'QuizRoomQuestions';

/**
 * PUT /rooms/{roomId}/questions
 * Body: { questionId, questionText?, options?, correctAnswer?, marks? }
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
  if (!questionId) return resp(400, { error: 'questionId is required' }, headers);

    const updates = [];
    const names = {};
    const values = {};

    if (questionText) { updates.push('#qt = :qt'); names['#qt'] = 'questionText'; values[':qt'] = questionText; }
    if (options) {
      if (!Array.isArray(options) || options.length < 2) return resp(400, { error: 'options must be an array with at least 2 items' }, headers);
      updates.push('#opt = :opt'); names['#opt'] = 'options'; values[':opt'] = options; }
    if (correctAnswer) {
      if (options && !options.includes(correctAnswer)) return resp(400, { error: 'correctAnswer must be one of the options' }, headers);
      updates.push('#ca = :ca'); names['#ca'] = 'correctAnswer'; values[':ca'] = correctAnswer; }
    if (marks !== undefined) { updates.push('#m = :m'); names['#m'] = 'marks'; values[':m'] = Number(marks); }

    updates.push('#u = :u'); names['#u'] = 'updatedAt'; values[':u'] = new Date().toISOString();

  if (updates.length === 1) return resp(400, { error: 'No fields to update' }, headers);

    const params = {
      TableName: TABLE,
      Key: { roomId, questionId },
      UpdateExpression: 'SET ' + updates.join(', '),
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ConditionExpression: 'attribute_exists(roomId) AND attribute_exists(questionId)',
      ReturnValues: 'ALL_NEW'
    };

    const result = await ddb.update(params).promise();
    return resp(200, { message: 'Question updated', question: result.Attributes }, headers);
  } catch (err) {
    console.error('updateRoomQuestion error:', err);
    if (err.code === 'ConditionalCheckFailedException') {
      return resp(404, { error: 'Question not found in this room' }, getCorsHeaders(event));
    }
    return resp(500, { error: 'Failed to update question', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
