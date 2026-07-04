# Quiz App - AWS Lambda Functions

AWS Lambda functions for managing quiz questions using DynamoDB and AWS SDK v2.

## 📁 Structure

```
lambda/
├── addQuestion/
│   └── index.js          # Add new quiz question
├── updateQuestion/
│   └── index.js          # Update existing question
├── getQuestions/
│   └── index.js          # Retrieve all questions
├── package.json          # Dependencies
└── README.md            # This file
```

## 🚀 Functions

### 1. **addQuestion**
Adds a new quiz question to DynamoDB.

**Request Body:**
```json
{
  "questionId": "q001",
  "questionText": "What is 2+2?",
  "options": ["2", "3", "4", "5"],
  "correctAnswer": "4",
  "marks": 10
}
```

**Response (201):**
```json
{
  "message": "Question added successfully",
  "question": {
    "questionId": "q001",
    "questionText": "What is 2+2?",
    "options": ["2", "3", "4", "5"],
    "correctAnswer": "4",
    "marks": 10,
    "createdAt": "2025-10-21T12:00:00.000Z",
    "updatedAt": "2025-10-21T12:00:00.000Z"
  }
}
```

**Error Codes:**
- `400` - Missing required fields or validation error
- `409` - Question with this ID already exists
- `500` - Internal server error

---

### 2. **updateQuestion**
Updates an existing quiz question by questionId.

**Request Body:**
```json
{
  "questionId": "q001",
  "questionText": "What is 3+3?",
  "marks": 15
}
```
> Only include fields you want to update. `questionId` is required.

**Response (200):**
```json
{
  "message": "Question updated successfully",
  "question": {
    "questionId": "q001",
    "questionText": "What is 3+3?",
    "options": ["2", "3", "4", "5"],
    "correctAnswer": "4",
    "marks": 15,
    "createdAt": "2025-10-21T12:00:00.000Z",
    "updatedAt": "2025-10-21T12:05:00.000Z"
  }
}
```

**Error Codes:**
- `400` - Missing questionId or no fields to update
- `404` - Question not found
- `500` - Internal server error

---

### 3. **getQuestions**
Retrieves all quiz questions from DynamoDB.

**Query Parameters (Optional):**
- `limit` - Number of items to return (default: 100)
- `lastEvaluatedKey` - Base64 encoded token for pagination

**Response (200):**
```json
{
  "message": "Questions retrieved successfully",
  "count": 3,
  "questions": [
    {
      "questionId": "q001",
      "questionText": "What is 2+2?",
      "options": ["2", "3", "4", "5"],
      "correctAnswer": "4",
      "marks": 10,
      "createdAt": "2025-10-21T12:00:00.000Z",
      "updatedAt": "2025-10-21T12:00:00.000Z"
    }
  ],
  "nextToken": "eyJxdWVzdGlvbklkIjoicTAwMyJ9"
}
```

**Error Codes:**
- `500` - Internal server error

---

## 🛠️ Setup & Deployment

### 1. **Install Dependencies**
```bash
cd lambda
npm install
```

### 2. **Create DynamoDB Table**

Table name: `QuizQuestions`

**Primary Key:**
- Partition Key: `questionId` (String)

**AWS CLI Command:**
```bash
aws dynamodb create-table \
  --table-name QuizQuestions \
  --attribute-definitions AttributeName=questionId,AttributeType=S \
  --key-schema AttributeName=questionId,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --region us-east-1
```

### 3. **Deploy Lambda Functions**

#### **Option A: AWS Console**
1. Go to AWS Lambda Console
2. Create 3 functions: `addQuestion`, `updateQuestion`, `getQuestions`
3. Runtime: **Node.js 18.x** or **Node.js 20.x**
4. Upload zip file for each function (include `node_modules/`)
5. Set environment variable: `TABLE_NAME=QuizQuestions`
6. Attach IAM role with DynamoDB permissions (see below)

#### **Option B: AWS CLI**

**Create deployment packages:**
```bash
cd addQuestion
zip -r ../addQuestion.zip . -x "*.git*"
cd ../updateQuestion
zip -r ../updateQuestion.zip . -x "*.git*"
cd ../getQuestions
zip -r ../getQuestions.zip . -x "*.git*"
cd ..
```

**Deploy functions:**
```bash
# Replace YOUR_ROLE_ARN with your Lambda execution role ARN
aws lambda create-function \
  --function-name addQuestion \
  --runtime nodejs20.x \
  --role YOUR_ROLE_ARN \
  --handler index.handler \
  --zip-file fileb://addQuestion.zip \
  --environment Variables={TABLE_NAME=QuizQuestions} \
  --region us-east-1

aws lambda create-function \
  --function-name updateQuestion \
  --runtime nodejs20.x \
  --role YOUR_ROLE_ARN \
  --handler index.handler \
  --zip-file fileb://updateQuestion.zip \
  --environment Variables={TABLE_NAME=QuizQuestions} \
  --region us-east-1

aws lambda create-function \
  --function-name getQuestions \
  --runtime nodejs20.x \
  --role YOUR_ROLE_ARN \
  --handler index.handler \
  --zip-file fileb://getQuestions.zip \
  --environment Variables={TABLE_NAME=QuizQuestions} \
  --region us-east-1
```

### 4. **IAM Role Permissions**

Lambda execution role needs these DynamoDB permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
        "dynamodb:Scan",
        "dynamodb:GetItem"
      ],
      "Resource": "arn:aws:dynamodb:us-east-1:YOUR_ACCOUNT_ID:table/QuizQuestions"
    },
    {
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "arn:aws:logs:*:*:*"
    }
  ]
}
```

### 5. **API Gateway Integration**

Create REST API with these endpoints:

| Method | Endpoint | Lambda Function |
|--------|----------|-----------------|
| POST | `/questions` | addQuestion |
| PUT | `/questions` | updateQuestion |
| GET | `/questions` | getQuestions |

**API Gateway Configuration:**
1. Create REST API
2. Create resource `/questions`
3. Add methods (POST, PUT, GET)
4. Set integration type: **Lambda Function**
5. Enable CORS
6. Deploy API to stage (e.g., `prod`)

---

## 🧪 Testing

### Test with AWS CLI

**Add Question:**
```bash
aws lambda invoke \
  --function-name addQuestion \
  --payload '{"body":"{\"questionId\":\"q001\",\"questionText\":\"What is 2+2?\",\"options\":[\"2\",\"3\",\"4\",\"5\"],\"correctAnswer\":\"4\",\"marks\":10}"}' \
  response.json
```

**Update Question:**
```bash
aws lambda invoke \
  --function-name updateQuestion \
  --payload '{"body":"{\"questionId\":\"q001\",\"marks\":15}"}' \
  response.json
```

**Get Questions:**
```bash
aws lambda invoke \
  --function-name getQuestions \
  --payload '{}' \
  response.json
```

### Test via API Gateway (after deployment)

**Add Question:**
```bash
curl -X POST https://YOUR_API_ID.execute-api.us-east-1.amazonaws.com/prod/questions \
  -H "Content-Type: application/json" \
  -d '{
    "questionId": "q001",
    "questionText": "What is 2+2?",
    "options": ["2", "3", "4", "5"],
    "correctAnswer": "4",
    "marks": 10
  }'
```

**Update Question:**
```bash
curl -X PUT https://YOUR_API_ID.execute-api.us-east-1.amazonaws.com/prod/questions \
  -H "Content-Type: application/json" \
  -d '{
    "questionId": "q001",
    "marks": 15
  }'
```

**Get Questions:**
```bash
curl https://YOUR_API_ID.execute-api.us-east-1.amazonaws.com/prod/questions
```

---

## 📝 Notes

- **AWS SDK v2** is used (DynamoDB.DocumentClient)
- All functions include CORS headers for browser compatibility
- Timestamps (`createdAt`, `updatedAt`) are automatically managed
- `addQuestion` prevents overwriting existing questions
- `updateQuestion` validates question exists before updating
- `getQuestions` supports pagination via `nextToken`
- All responses follow consistent JSON format with proper HTTP status codes

---

## 🔒 Security Best Practices

1. Use environment variables for table names
2. Implement API Gateway authentication (API Keys, IAM, Cognito)
3. Enable CloudWatch logging for monitoring
4. Use VPC endpoints for DynamoDB if Lambda is in VPC
5. Implement request throttling in API Gateway
6. Validate and sanitize all inputs
7. Use least privilege IAM policies

---

## 📊 Monitoring

- Check CloudWatch Logs for each Lambda function
- Monitor DynamoDB metrics (read/write capacity, throttles)
- Set up CloudWatch Alarms for errors and throttling
- Use X-Ray for distributed tracing (optional)

---

## 🚧 Future Enhancements

- Add authentication middleware
- Implement batch operations
- Add question categories/tags
- Support for images in questions
- Implement soft delete
- Add search/filter capabilities
- Rate limiting per user
