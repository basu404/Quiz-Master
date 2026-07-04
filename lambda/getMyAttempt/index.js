const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';
const RESPONSES_TABLE = process.env.RESPONSES_TABLE_NAME || 'QuizRoomResponses';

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

function getUserFromEvent(event) {
  const claims = event.requestContext?.authorizer?.claims || {};
  return {
    userId: claims.sub || 'anonymous',
    username: claims['cognito:username'] || claims['preferred_username'] || claims['username'] || null,
    name: claims['name'] || null,
    email: claims['email'] || null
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

    const user = getUserFromEvent(event);

    // Load room to get current round start time
    const roomRes = await ddb.get({ TableName: ROOMS_TABLE, Key: { roomId } }).promise();
    const room = roomRes.Item;
    if (!room) return resp(404, { error: 'Room not found' }, headers);

    const since = room.startedAt || null; // ISO string

    // Query responses for the room, filter to this user and current round window
    const qParams = {
      TableName: RESPONSES_TABLE,
      KeyConditionExpression: '#rid = :roomId',
      ExpressionAttributeNames: { '#rid': 'roomId' },
      ExpressionAttributeValues: { ':roomId': roomId }
    };
    let responses = [];
    let lastEval;
    do {
      const page = await ddb.query({ ...qParams, ExclusiveStartKey: lastEval }).promise();
      const items = page.Items || [];
      responses.push(...items);
      lastEval = page.LastEvaluatedKey;
    } while (lastEval);

    // Filter by user and startedAt if present
    responses = responses.filter(r => r.userId === user.userId && (!since || (r.answeredAt && r.answeredAt >= since)));

    const totalScore = responses.reduce((acc, r) => acc + Number(r.marksAwarded || 0), 0);
    const totalQuestions = responses.length;

    const answers = responses.map(r => ({
      questionId: r.questionId,
      selectedAnswer: r.selectedAnswer,
      correctAnswer: r.correctAnswer,
      isCorrect: !!r.isCorrect,
      marksAwarded: Number(r.marksAwarded || 0),
      questionMarks: Number(r.questionMarks || 0),
      answeredAt: r.answeredAt || null,
      timeTakenMs: r.timeTakenMs || null
    }));

    return resp(200, {
      message: 'My attempt',
      roomId,
      round: typeof room.round === 'number' ? room.round : 0,
      startedAt: since,
      attempted: answers.length > 0,
      totalQuestions,
      totalScore,
      answers
    }, headers);
  } catch (err) {
    console.error('getMyAttempt error:', err);
    return resp(500, { error: 'Failed to get my attempt', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
