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

async function batchDelete(items) {
  if (!items || items.length === 0) return 0;
  const chunks = [];
  for (let i = 0; i < items.length; i += 25) chunks.push(items.slice(i, i + 25));
  let total = 0;
  for (const chunk of chunks) {
    const req = {
      RequestItems: {
        [RESPONSES_TABLE]: chunk.map(it => ({ DeleteRequest: { Key: { roomId: it.roomId, ukey: it.ukey } } }))
      }
    };
    const res = await ddb.batchWrite(req).promise();
    const unprocessed = res.UnprocessedItems && res.UnprocessedItems[RESPONSES_TABLE] ? res.UnprocessedItems[RESPONSES_TABLE] : [];
    total += (chunk.length - unprocessed.length);
    // Best-effort retry for unprocessed
    let retries = 0;
    let pending = unprocessed;
    while (pending.length && retries < 3) {
      await new Promise(r => setTimeout(r, 200 * (retries + 1)));
      const retryReq = { RequestItems: { [RESPONSES_TABLE]: pending } };
      const retryRes = await ddb.batchWrite(retryReq).promise();
      pending = retryRes.UnprocessedItems && retryRes.UnprocessedItems[RESPONSES_TABLE] ? retryRes.UnprocessedItems[RESPONSES_TABLE] : [];
      total += (unprocessed.length - (pending.length || 0));
      retries++;
    }
  }
  return total;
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

    // Query all responses for this room (paginated), filter to current user and current round, then delete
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

    const toDelete = responses.filter(r => r.userId === user.userId && (!since || (r.answeredAt && r.answeredAt >= since)));

    const deleted = await batchDelete(toDelete);

    return resp(200, { message: 'Reattempt enabled; previous attempt cleared for this round', roomId, deleted }, headers);
  } catch (err) {
    console.error('reattemptRoom error:', err);
    return resp(500, { error: 'Failed to enable reattempt', details: err.message }, getCorsHeaders(event));
  }
};

function resp(statusCode, body, headers) {
  return {
    statusCode,
    headers: headers || { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  };
}
