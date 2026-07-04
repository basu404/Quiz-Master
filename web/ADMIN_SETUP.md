# Admin Dashboard Setup Guide

## Overview
The Admin Dashboard is a protected React component that allows users in the **Admins** Cognito group to manage quiz questions through API Gateway endpoints.

## Features

### ✅ Authentication & Authorization
- **Cognito Group Check**: Only users in the `Admins` group can access the dashboard
- **JWT Token**: Automatically includes Cognito JWT in Authorization header for all API calls
- **Auto-redirect**: Non-admin users are redirected to login page

### ✅ Question Management
1. **View All Questions**: List all questions with full details
2. **Add Questions**: Form with validation for new questions
3. **Update Questions**: Edit existing questions by ID
4. **Real-time Feedback**: Success/error messages for all operations

## Prerequisites

### 1. AWS Cognito Setup
Your Cognito User Pool must have an **Admins** group:

```bash
aws cognito-idp create-group \
  --group-name Admins \
  --user-pool-id YOUR_USER_POOL_ID \
  --description "Administrator users with full access"
```

### 2. Add User to Admins Group

```bash
aws cognito-idp admin-add-user-to-group \
  --user-pool-id YOUR_USER_POOL_ID \
  --username YOUR_USERNAME \
  --group-name Admins
```

### 3. API Gateway Setup
Deploy the Lambda functions and configure API Gateway:

**Endpoints Required:**
- `POST /questions` → addQuestion Lambda
- `PUT /questions` → updateQuestion Lambda
- `GET /questions` → getQuestions Lambda

**Enable Cognito Authorizer:**
```bash
# Create Cognito User Pool Authorizer in API Gateway
aws apigateway create-authorizer \
  --rest-api-id YOUR_API_ID \
  --name CognitoAuthorizer \
  --type COGNITO_USER_POOLS \
  --provider-arns arn:aws:cognito-idp:REGION:ACCOUNT:userpool/YOUR_USER_POOL_ID \
  --identity-source method.request.header.Authorization
```

### 4. Environment Variables
Update `.env` file:

```bash
VITE_USER_POOL_ID=eu-north-1_U21Bb0WHf
VITE_APP_CLIENT_ID=1407lbr3n161fejj0aapjnvo45
VITE_API_GATEWAY_URL=https://your-api-id.execute-api.us-east-1.amazonaws.com/prod
```

## Usage

### Access the Dashboard

1. **Login** with admin credentials at `/`
2. Navigate to `/admin` or add a link in your app
3. Dashboard will verify you're in the Admins group
4. If not admin, you'll be redirected with an error message

### Add a Question

1. Click **"Add Question"** tab
2. Fill in all required fields:
   - **Question ID**: Unique identifier (e.g., `q001`)
   - **Question Text**: The actual question
   - **Options**: At least 2 options (up to 4)
   - **Correct Answer**: Must be one of the options
   - **Marks**: Point value (number)
3. Click **"Add Question"**
4. Success message will appear

### Update a Question

**Option A: From List**
1. Go to **"Questions List"** tab
2. Click **"Edit"** on any question
3. Form auto-fills with current values
4. Modify desired fields
5. Click **"Update Question"**

**Option B: Direct Entry**
1. Click **"Update Question"** tab
2. Enter **Question ID** (required)
3. Fill in fields you want to update (leave others empty)
4. Click **"Update Question"**

### View All Questions

1. Click **"Questions List"** tab
2. Questions load automatically
3. Click **"Refresh"** to reload
4. Each question shows:
   - Question ID & text
   - All options (correct answer highlighted)
   - Marks
   - Created/Updated timestamps
   - Edit button

## API Integration

### Headers
All API calls include:
```javascript
{
  'Content-Type': 'application/json',
  'Authorization': 'Bearer <COGNITO_JWT_TOKEN>'
}
```

### Request/Response Examples

**Add Question:**
```javascript
POST /questions
{
  "questionId": "q001",
  "questionText": "What is 2+2?",
  "options": ["2", "3", "4", "5"],
  "correctAnswer": "4",
  "marks": 10
}

// Response 201
{
  "message": "Question added successfully",
  "question": { ...question object with timestamps... }
}
```

**Update Question:**
```javascript
PUT /questions
{
  "questionId": "q001",
  "marks": 15  // Only update marks
}

// Response 200
{
  "message": "Question updated successfully",
  "question": { ...updated question... }
}
```

**Get Questions:**
```javascript
GET /questions?limit=100

// Response 200
{
  "message": "Questions retrieved successfully",
  "count": 5,
  "questions": [ ...array of questions... ]
}
```

## Form Validation

### Add Question Form
- ✅ All fields required
- ✅ At least 2 options must be filled
- ✅ Correct answer must be one of the provided options
- ✅ Marks must be a positive number

### Update Question Form
- ✅ Question ID required
- ✅ At least one field to update
- ✅ If updating options and correctAnswer together, validation applies
- ✅ Empty fields are ignored (won't update)

## Error Handling

### Authentication Errors
- **Not logged in**: Redirected to login page
- **Not in Admins group**: "Access Denied" message + redirect
- **Session expired**: Token refresh or re-login required

### API Errors
- **400**: Validation error (missing fields, invalid data)
- **404**: Question not found (update only)
- **409**: Duplicate question ID (add only)
- **500**: Server error

All errors display in Alert component at top of page.

## Components Structure

```
src/
├── components/
│   ├── AdminDashboard.jsx      # Main dashboard component
│   └── AuthPage.jsx             # Login/signup page
├── services/
│   └── api.js                   # API service with Cognito integration
└── App.jsx                      # Routes configuration
```

## Security Best Practices

1. **Never commit `.env`** - Add to `.gitignore`
2. **Use HTTPS** for API Gateway in production
3. **Enable CORS** properly on API Gateway
4. **Set token expiration** in Cognito User Pool
5. **Implement rate limiting** in API Gateway
6. **Use least privilege IAM** for Lambda functions
7. **Enable CloudWatch logs** for monitoring

## Testing

### Test Admin Access

1. **Create test user:**
```bash
aws cognito-idp admin-create-user \
  --user-pool-id YOUR_USER_POOL_ID \
  --username testadmin \
  --temporary-password TempPass123! \
  --user-attributes Name=email,Value=admin@example.com
```

2. **Add to Admins group:**
```bash
aws cognito-idp admin-add-user-to-group \
  --user-pool-id YOUR_USER_POOL_ID \
  --username testadmin \
  --group-name Admins
```

3. **Login** at `/` and navigate to `/admin`

### Test Non-Admin User

1. Create user without adding to Admins group
2. Login and try accessing `/admin`
3. Should see "Access Denied" message

## Troubleshooting

### "Access Denied" for Admin User
- Verify user is in Admins group:
```bash
aws cognito-idp admin-list-groups-for-user \
  --user-pool-id YOUR_USER_POOL_ID \
  --username YOUR_USERNAME
```

### API Calls Failing
- Check API Gateway URL in `.env`
- Verify Cognito Authorizer is enabled
- Check Lambda function logs in CloudWatch
- Verify CORS is enabled on API Gateway

### Token Not Being Sent
- Check browser console for errors
- Verify Cognito SDK is loaded in `index.html`
- Check `api.js` service functions

### Questions Not Loading
- Check API Gateway endpoint is correct
- Verify DynamoDB table exists and has correct permissions
- Check Lambda execution role has DynamoDB read permissions

## Next Steps

1. **Add Delete Functionality**: Implement DELETE endpoint
2. **Add Search/Filter**: Filter questions by ID, text, marks
3. **Add Pagination**: Handle large question sets
4. **Add Categories**: Organize questions by topic
5. **Add Bulk Operations**: Import/export questions
6. **Add Question Preview**: Test mode for questions
7. **Add Analytics**: Track question usage and performance

## Support

For issues or questions:
- Check CloudWatch logs for Lambda errors
- Review API Gateway execution logs
- Check browser console for JavaScript errors
- Verify Cognito User Pool configuration
