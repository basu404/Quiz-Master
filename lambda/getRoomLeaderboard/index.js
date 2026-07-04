const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();

const RESPONSES_TABLE = process.env.RESPONSES_TABLE_NAME || 'QuizRoomResponses';
const ATTENDEES_TABLE = process.env.ATTENDEES_TABLE_NAME || 'QuizRoomAttendees';
const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';
const ACTIVE_WINDOW_MS = Number(process.env.ACTIVE_WINDOW_MS || 30000); // consider user active if seen within last 30s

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

    // Anyone authenticated can view the leaderboard; privacy: return minimal fields only

    // Load room to get current round start time
    const roomPromise = ddb.get({
      TableName: ROOMS_TABLE,
      Key: { roomId }
    }).promise();

    const attPromise = ddb.query({
      TableName: ATTENDEES_TABLE,
      KeyConditionExpression: '#rid = :roomId',
      ExpressionAttributeNames: { '#rid': 'roomId' },
      ExpressionAttributeValues: { ':roomId': roomId }
    }).promise();

    const [roomRes, attRes] = await Promise.all([roomPromise, attPromise]);
    const room = roomRes.Item || {};
    const since = room.startedAt || null; // ISO string

    // Query responses for the room, filtered to current round if startedAt exists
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

  const now = Date.now();
  // Only consider currently-present attendees based on recent heartbeat
  const activeAttendees = attendees.filter(a => a.lastSeenAt && (now - Number(a.lastSeenAt)) <= ACTIVE_WINDOW_MS);

    const byUser = new Map();

    // Seed with ACTIVE attendees only (score 0)
    for (const a of activeAttendees) {
      const displayName = a.name || a.username || (a.email ? a.email.split('@')[0] : a.userId);
      byUser.set(a.userId, {
        userId: a.userId,
        displayName,
        totalScore: 0,
        totalQuestions: 0,
        lastJoinedAt: a.lastJoinedAt || null
      });
    }

    for (const r of responses) {
      // Only count scores for users currently active
      if (!byUser.has(r.userId)) continue;
      const u = byUser.get(r.userId);
      u.totalScore += Number(r.marksAwarded || 0);
      u.totalQuestions += 1;
    }

    const leaderboard = Array.from(byUser.values()).sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return (a.displayName || '').toLowerCase().localeCompare((b.displayName || '').toLowerCase());
    });

    return resp(200, { message: 'Leaderboard', roomId, count: leaderboard.length, leaderboard }, headers);
  } catch (err) {
    console.error('getRoomLeaderboard error:', err);
    return resp(500, { error: 'Failed to get leaderboard', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
