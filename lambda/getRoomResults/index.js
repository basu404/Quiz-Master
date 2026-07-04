const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const RESPONSES_TABLE = process.env.RESPONSES_TABLE_NAME || 'QuizRoomResponses';
const ATTENDEES_TABLE = process.env.ATTENDEES_TABLE_NAME || 'QuizRoomAttendees';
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
    const groups = extractGroupsFromEvent(event);
    if (!groups.includes('Admins')) return resp(403, { error: 'Admins only' }, headers);

    const roomId = event.pathParameters?.roomId;
    if (!roomId) return resp(400, { error: 'Missing roomId in path' }, headers);

    // Load room to get current round start time
    const roomPromise = ddb.get({
      TableName: ROOMS_TABLE,
      Key: { roomId }
    }).promise();

    // Query attendees for the room (to include users who joined but didn't answer)
    const attPromise = ddb.query({
      TableName: ATTENDEES_TABLE,
      KeyConditionExpression: '#rid = :roomId',
      ExpressionAttributeNames: { '#rid': 'roomId' },
      ExpressionAttributeValues: { ':roomId': roomId }
    }).promise();

    const [roomRes, attRes] = await Promise.all([roomPromise, attPromise]);
    const room = roomRes.Item || {};
    const since = room.startedAt || null; // ISO string

    // Query responses for the room; filter to current round if startedAt is set
    const respParams = {
      TableName: RESPONSES_TABLE,
      KeyConditionExpression: '#rid = :roomId',
      ExpressionAttributeNames: { '#rid': 'roomId' },
      ExpressionAttributeValues: { ':roomId': roomId }
    };
    if (since) {
      respParams.FilterExpression = '#ans >= :since';
      respParams.ExpressionAttributeNames['#ans'] = 'answeredAt';
      respParams.ExpressionAttributeValues[':since'] = since;
    }
    const respRes = await ddb.query(respParams).promise();
    const responses = respRes.Items || [];
    const attendees = attRes.Items || [];

    // Aggregate scores and answers per user
    const byUser = new Map();

    // Seed with attendees (score 0 if no answers)
    for (const a of attendees) {
      const existing = byUser.get(a.userId) || {
        userId: a.userId,
        username: a.username || null,
        name: a.name || null,
        email: a.email || null,
        lastJoinedAt: a.lastJoinedAt || null,
        totalScore: 0,
        totalQuestions: 0,
        answers: []
      };
      byUser.set(a.userId, existing);
    }

    for (const r of responses) {
      const userId = r.userId;
      if (!byUser.has(userId)) {
        byUser.set(userId, {
          userId,
          username: r.username || null,
          name: r.name || null,
          email: r.email || null,
          lastJoinedAt: null,
          totalScore: 0,
          totalQuestions: 0,
          answers: []
        });
      }
      const u = byUser.get(userId);
      u.totalScore += Number(r.marksAwarded || 0);
      u.totalQuestions += 1;
      u.answers.push({
        questionId: r.questionId,
        selectedAnswer: r.selectedAnswer,
        correctAnswer: r.correctAnswer,
        isCorrect: !!r.isCorrect,
        marksAwarded: Number(r.marksAwarded || 0),
        questionMarks: Number(r.questionMarks || 0),
        answeredAt: r.answeredAt || null,
        timeTakenMs: r.timeTakenMs || null
      });
    }

    // Build sorted results by score desc then name
    const results = Array.from(byUser.values()).sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      const an = (a.name || a.username || '').toLowerCase();
      const bn = (b.name || b.username || '').toLowerCase();
      return an.localeCompare(bn);
    });

    return resp(200, {
      message: 'Room results',
      roomId,
      round: typeof room.round === 'number' ? room.round : 0,
      startedAt: since,
      count: results.length,
      results
    }, headers);
  } catch (err) {
    console.error('getRoomResults error:', err);
    return resp(500, { error: 'Failed to get results', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
