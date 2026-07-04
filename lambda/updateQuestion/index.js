const AWS = require('aws-sdk');
const dynamoDB = new AWS.DynamoDB.DocumentClient();

const TABLE_NAME = process.env.TABLE_NAME || 'QuizQuestions';

/**
 * AWS Lambda function to update an existing quiz question in DynamoDB
 * 
 * Expected event body:
 * {
 *   "questionId": "q001",
 *   "questionText": "What is 2+2?",  // Optional
 *   "options": ["2", "3", "4", "5"],  // Optional
 *   "correctAnswer": "4",              // Optional
 *   "marks": 10                        // Optional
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
    
    // Validate questionId
    const { questionId, questionText, options, correctAnswer, marks } = body;
    
    if (!questionId) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'questionId is required'
        })
      };
    }

    // Check if there's anything to update
    if (!questionText && !options && !correctAnswer && marks === undefined) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'At least one field to update is required',
          updatableFields: ['questionText', 'options', 'correctAnswer', 'marks']
        })
      };
    }

    // Validate options if provided
    if (options && (!Array.isArray(options) || options.length === 0)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'options must be a non-empty array'
        })
      };
    }

    // Validate correctAnswer is in options if both are provided
    if (correctAnswer && options && !options.includes(correctAnswer)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          error: 'correctAnswer must be one of the options'
        })
      };
    }

    // Build update expression dynamically
    const updateExpressions = [];
    const expressionAttributeNames = {};
    const expressionAttributeValues = {};

    if (questionText) {
      updateExpressions.push('#questionText = :questionText');
      expressionAttributeNames['#questionText'] = 'questionText';
      expressionAttributeValues[':questionText'] = questionText;
    }

    if (options) {
      updateExpressions.push('#options = :options');
      expressionAttributeNames['#options'] = 'options';
      expressionAttributeValues[':options'] = options;
    }

    if (correctAnswer) {
      updateExpressions.push('#correctAnswer = :correctAnswer');
      expressionAttributeNames['#correctAnswer'] = 'correctAnswer';
      expressionAttributeValues[':correctAnswer'] = correctAnswer;
    }

    if (marks !== undefined) {
      updateExpressions.push('#marks = :marks');
      expressionAttributeNames['#marks'] = 'marks';
      expressionAttributeValues[':marks'] = Number(marks);
    }

    // Always update the updatedAt timestamp
    updateExpressions.push('#updatedAt = :updatedAt');
    expressionAttributeNames['#updatedAt'] = 'updatedAt';
    expressionAttributeValues[':updatedAt'] = new Date().toISOString();

    // Update item in DynamoDB
    const params = {
      TableName: TABLE_NAME,
      Key: { questionId },
      UpdateExpression: `SET ${updateExpressions.join(', ')}`,
      ExpressionAttributeNames: expressionAttributeNames,
      ExpressionAttributeValues: expressionAttributeValues,
      ConditionExpression: 'attribute_exists(questionId)', // Ensure question exists
      ReturnValues: 'ALL_NEW'
    };

    const result = await dynamoDB.update(params).promise();

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        message: 'Question updated successfully',
        question: result.Attributes
      })
    };

  } catch (error) {
    console.error('Error updating question:', error);

    // Handle conditional check failed (question doesn't exist)
    if (error.code === 'ConditionalCheckFailedException') {
      return {
        statusCode: 404,
        headers: getCorsHeaders(event),
        body: JSON.stringify({
          error: 'Question not found'
        })
      };
    }

    return {
      statusCode: 500,
      headers: getCorsHeaders(event),
      body: JSON.stringify({
        error: 'Failed to update question',
        details: error.message
      })
    };
  }
};
