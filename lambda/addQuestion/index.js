const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();

const TABLE_NAME = process.env.TABLE_NAME || 'QuizQuestions';

/**
 * AWS Lambda function to add a new quiz question to DynamoDB
 * 
 * Expected event body:
 * {
 *   "questionId": "q001",
 *   "questionText": "What is 2+2?",
 *   "options": ["2", "3", "4", "5"],
 *   "correctAnswer": "4",
 *   "marks": 10
 * }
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
    // Parse request body
    const body = typeof event.body === 'string' ? JSON.parse(event.body) : event.body;
    
    // Validate required fields
    const { questionId, questionText, options, correctAnswer, marks } = body;
    
    if (!questionId || !questionText || !options || !correctAnswer || marks === undefined) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'Missing required fields',
          required: ['questionId', 'questionText', 'options', 'correctAnswer', 'marks']
        })
      };
    }

    // Validate options is an array
    if (!Array.isArray(options) || options.length === 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'options must be a non-empty array'
        })
      };
    }

    // Validate correctAnswer is in options
    if (!options.includes(correctAnswer)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'correctAnswer must be one of the options'
        })
      };
    }

    // Create item with timestamp
    const item = {
      questionId,
      questionText,
      options,
      correctAnswer,
      marks: Number(marks),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Put item in DynamoDB
    const params = {
      TableName: TABLE_NAME,
      Item: item,
      ConditionExpression: 'attribute_not_exists(questionId)' // Prevent overwriting existing question
    };

    await dynamoDB.put(params).promise();

    return {
      statusCode: 201,
      headers,
      body: JSON.stringify({
        message: 'Question added successfully',
        question: item
      })
    };

  } catch (error) {
    console.error('Error adding question:', error);

    // Handle conditional check failed (duplicate questionId)
    if (error.code === 'ConditionalCheckFailedException') {
      return {
        statusCode: 409,
        headers: getCorsHeaders(event),
        body: JSON.stringify({
          error: 'Question with this ID already exists'
        })
      };
    }

    return {
      statusCode: 500,
      headers: getCorsHeaders(event),
      body: JSON.stringify({
        error: 'Failed to add question',
        details: error.message
      })
    };
  }
};
