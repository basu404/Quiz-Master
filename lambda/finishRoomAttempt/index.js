const AWS = require('aws-sdk');
const ddb = new AWS.DynamoDB.DocumentClient();
const ses = new AWS.SES({ apiVersion: '2010-12-01', region: process.env.SES_REGION || process.env.AWS_REGION });

const ROOMS_TABLE = process.env.ROOMS_TABLE_NAME || 'QuizRooms';
const RESPONSES_TABLE = process.env.RESPONSES_TABLE_NAME || 'QuizRoomResponses';
const SENDER_EMAIL = process.env.SENDER_EMAIL || null; // e.g., no-reply@yourdomain.com (must be verified in SES if in sandbox)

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
    if (!user.email) {
      return resp(400, { error: 'No email on user profile; cannot send score email.' }, headers);
    }

    // Load room to get round start time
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

    // Build a simple score email
    const round = typeof room.round === 'number' ? room.round : undefined;
    const subject = `Your quiz score for room ${roomId}${round ? ` (Round ${round})` : ''}`;
    const html = `
      <div style="font-family: Arial, sans-serif;">
        <h2>Your quiz score</h2>
        <p>Room: <b>${roomId}</b>${round ? ` • Round: <b>${round}</b>` : ''}</p>
        <p>Total questions answered: <b>${totalQuestions}</b></p>
        <p>Total score: <b>${totalScore}</b></p>
        <p>Thank you for participating!</p>
      </div>
    `;

    if (!SENDER_EMAIL) {
      return resp(200, { message: 'Finish recorded, but no email sent (SENDER_EMAIL not configured).', roomId, totalQuestions, totalScore }, headers);
    }

    // Send email via SES (best-effort). If SES fails (e.g., sandbox, unverified identity), don't fail the whole request.
    try {
      await ses.sendEmail({
        Source: SENDER_EMAIL,
        Destination: { ToAddresses: [user.email] },
        Message: {
          Subject: { Data: subject },
          Body: { Html: { Data: html } }
        }
      }).promise();
      return resp(200, { message: 'Score emailed', roomId, totalQuestions, totalScore, recipient: user.email }, headers);
    } catch (emailErr) {
      console.error('SES sendEmail failed:', emailErr);
      return resp(200, { message: 'Finish recorded, but email not sent', reason: emailErr.message, roomId, totalQuestions, totalScore, recipient: user.email }, headers);
    }
  } catch (err) {
    console.error('finishRoomAttempt error:', err);
    return resp(500, { error: 'Failed to finish and email score', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
