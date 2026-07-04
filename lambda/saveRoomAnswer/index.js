const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const ROOM_QUESTIONS_TABLE = process.env.ROOM_QUESTIONS_TABLE_NAME || 'QuizRoomQuestions';
const RESPONSES_TABLE = process.env.RESPONSES_TABLE_NAME || 'QuizRoomResponses';

function getUserFromEvent(event) {
  const claims = event.requestContext?.authorizer?.claims || {};
  return {
    userId: claims.sub || 'anonymous',
    username: claims['cognito:username'] || claims['preferred_username'] || claims['username'] || null,
    name: claims['name'] || null,
    email: claims['email'] || null
  };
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

    const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    const { questionId, selectedAnswer, timeTakenMs } = body || {};
    if (!questionId || (typeof selectedAnswer !== 'string' && typeof selectedAnswer !== 'number')) {
  return resp(400, { error: 'questionId and selectedAnswer are required' }, headers);
    }

    // Load question to verify correctness and marks
    const qres = await ddb.get({
      TableName: ROOM_QUESTIONS_TABLE,
      Key: { roomId, questionId }
    }).promise();

    const question = qres.Item;
  if (!question) return resp(404, { error: 'Question not found for room' }, headers);

    const correct = question.correctAnswer;
    const options = Array.isArray(question.options) ? question.options : [];

    // Normalize helper (trim and unify whitespace + case)
    const norm = (v) => String(v ?? '')
      .trim()
      .replace(/\s+/g, ' ')
      .toLowerCase();

    // Allow client to send either the option text or a choice letter/index
    let selectedResolved = selectedAnswer;
    if (typeof selectedAnswer === 'string') {
      const s = selectedAnswer.trim();
      if (/^[A-Da-d]$/.test(s) && options.length) {
        const idx = s.toUpperCase().charCodeAt(0) - 'A'.charCodeAt(0);
        if (idx >= 0 && idx < options.length) selectedResolved = options[idx];
      }
    } else if (typeof selectedAnswer === 'number' && options.length) {
      const idx = Number(selectedAnswer);
      if (idx >= 0 && idx < options.length) selectedResolved = options[idx];
    }

    const isCorrect = norm(selectedResolved) === norm(correct);
    const marksAwarded = isCorrect ? (question.marks || 0) : 0;

    const user = getUserFromEvent(event);
    const now = new Date().toISOString();

    // Store under PK roomId, SK ukey = "${userId}#${questionId}"
    const ukey = `${user.userId}#${questionId}`;

    await ddb.put({
      TableName: RESPONSES_TABLE,
      Item: {
        roomId,
        ukey,
        userId: user.userId,
        username: user.username,
        name: user.name,
        email: user.email,
        questionId,
  selectedAnswer: typeof selectedResolved === 'string' ? selectedResolved : String(selectedResolved),
        correctAnswer: correct,
        isCorrect,
        marksAwarded,
        questionMarks: question.marks || 0,
        answeredAt: now,
        timeTakenMs: typeof timeTakenMs === 'number' ? timeTakenMs : null
      }
    }).promise();

    return resp(200, { message: 'Answer saved', isCorrect, marksAwarded }, headers);
  } catch (err) {
    console.error('saveRoomAnswer error:', err);
    return resp(500, { error: 'Failed to save answer', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
