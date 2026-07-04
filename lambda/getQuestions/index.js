const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();

const TABLE_NAME = process.env.TABLE_NAME || 'QuizQuestions';

/**
 * AWS Lambda function to retrieve all quiz questions from DynamoDB
 * 
 * Optional query parameters:
 * - limit: Number of items to return (default: 100)
 * - lastEvaluatedKey: For pagination (base64 encoded)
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
  console.log('Received event:', JSON.stringify(event, null, 2));

  try {
    if (event.httpMethod === 'OPTIONS') {
      return { statusCode: 200, headers: getCorsHeaders(event), body: '' };
    }
    const headers = getCorsHeaders(event);
    // Parse query parameters
    const queryParams = event.queryStringParameters || {};
    const limit = queryParams.limit ? parseInt(queryParams.limit) : 100;
    let lastEvaluatedKey = null;

    // Decode lastEvaluatedKey if provided for pagination
    if (queryParams.lastEvaluatedKey) {
      try {
        lastEvaluatedKey = JSON.parse(
          Buffer.from(queryParams.lastEvaluatedKey, 'base64').toString('utf-8')
        );
      } catch (error) {
        console.error('Invalid lastEvaluatedKey:', error);
      }
    }

    // Scan DynamoDB table
    const params = {
      TableName: TABLE_NAME,
      Limit: limit
    };

    if (lastEvaluatedKey) {
      params.ExclusiveStartKey = lastEvaluatedKey;
    }

    const result = await dynamoDB.scan(params).promise();

    // Encode the LastEvaluatedKey for pagination
    let nextToken = null;
    if (result.LastEvaluatedKey) {
      nextToken = Buffer.from(
        JSON.stringify(result.LastEvaluatedKey)
      ).toString('base64');
    }

    // Sort questions by questionId for consistent ordering
    const sortedQuestions = result.Items.sort((a, b) => {
      return a.questionId.localeCompare(b.questionId);
    });

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        message: 'Questions retrieved successfully',
        count: result.Items.length,
        questions: sortedQuestions,
        ...(nextToken && { nextToken })
      })
    };

  } catch (error) {
    console.error('Error retrieving questions:', error);

    return {
      statusCode: 500,
      headers: getCorsHeaders(event),
      body: JSON.stringify({
        error: 'Failed to retrieve questions',
        details: error.message
      })
    };
  }
};
