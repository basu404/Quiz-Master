/**
 * API Service for making authenticated requests to API Gateway
 */

const API_BASE_URL = import.meta.env.VITE_API_GATEWAY_URL || 'https://your-api-id.execute-api.us-east-1.amazonaws.com/prod';

/**
 * Get the current user's JWT token from Cognito session
 */
export const getCurrentUserToken = async () => {
  if (typeof window.AmazonCognitoIdentity === 'undefined') {
    throw new Error('Cognito SDK not loaded');
  }

  const poolData = {
    UserPoolId: import.meta.env.VITE_USER_POOL_ID || "YOUR_USER_POOL_ID",
    ClientId: import.meta.env.VITE_APP_CLIENT_ID || "YOUR_APP_CLIENT_ID"
  };

  const userPool = new window.AmazonCognitoIdentity.CognitoUserPool(poolData);
  const cognitoUser = userPool.getCurrentUser();

  if (!cognitoUser) {
    throw new Error('No user logged in');
  }

  return new Promise((resolve, reject) => {
    cognitoUser.getSession((err, session) => {
      if (err) {
        reject(err);
        return;
      }

      if (!session.isValid()) {
        reject(new Error('Session is invalid'));
        return;
      }

      resolve(session.getIdToken().getJwtToken());
    });
  });
};

/**
 * Get current user's groups from Cognito token
 */
export const getCurrentUserGroups = async () => {
  if (typeof window.AmazonCognitoIdentity === 'undefined') {
    throw new Error('Cognito SDK not loaded');
  }

  const poolData = {
    UserPoolId: import.meta.env.VITE_USER_POOL_ID || "YOUR_USER_POOL_ID",
    ClientId: import.meta.env.VITE_APP_CLIENT_ID || "YOUR_APP_CLIENT_ID"
  };

  const userPool = new window.AmazonCognitoIdentity.CognitoUserPool(poolData);
  const cognitoUser = userPool.getCurrentUser();

  if (!cognitoUser) {
    return [];
  }

  return new Promise((resolve, reject) => {
    cognitoUser.getSession((err, session) => {
      if (err) {
        reject(err);
        return;
      }

      if (!session.isValid()) {
        resolve([]);
        return;
      }

      const idToken = session.getIdToken();
      const payload = idToken.payload;
      const groups = payload['cognito:groups'] || [];
      resolve(groups);
    });
  });
};

/**
 * Check if current user is in Admin group
 */
export const isUserAdmin = async () => {
  try {
    const groups = await getCurrentUserGroups();
    return groups.includes('Admins');
  } catch (error) {
    console.error('Error checking admin status:', error);
    return false;
  }
};

/**
 * Make authenticated API request
 */
const makeAuthenticatedRequest = async (endpoint, options = {}) => {
  try {
    const token = await getCurrentUserToken();

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
        ...options.headers
      }
    });

    const data = await response.json();

    if (!response.ok) {
      const details = data && data.details ? `: ${data.details}` : '';
      const message = data && data.error ? `${data.error}${details}` : `HTTP ${response.status}: ${response.statusText}`;
      throw new Error(message);
    }

    return data;
  } catch (error) {
    console.error(`API Error (${endpoint}):`, error);
    throw error;
  }
};

/**
 * Add a new question
 */
export const addQuestion = async (questionData) => {
  return makeAuthenticatedRequest('/questions', {
    method: 'POST',
    body: JSON.stringify(questionData)
  });
};

/**
 * Create a new room (Admins only)
 */
export const createRoom = async ({ roomId, roomName, password }) => {
  return makeAuthenticatedRequest('/rooms', {
    method: 'POST',
    body: JSON.stringify({ roomId, roomName, password })
  });
};

/**
 * Join a room (any authenticated user)
 */
export const joinRoom = async ({ roomId, password }) => {
  return makeAuthenticatedRequest('/rooms/join', {
    method: 'POST',
    body: JSON.stringify({ roomId, password })
  });
};

/**
 * Update an existing question
 */
export const updateQuestion = async (questionData) => {
  return makeAuthenticatedRequest('/questions', {
    method: 'PUT',
    body: JSON.stringify(questionData)
  });
};

/**
 * Get all questions
 */
export const getQuestions = async (limit = 100, lastEvaluatedKey = null) => {
  const params = new URLSearchParams();
  if (limit) params.append('limit', limit);
  if (lastEvaluatedKey) params.append('lastEvaluatedKey', lastEvaluatedKey);

  const queryString = params.toString() ? `?${params.toString()}` : '';
  return makeAuthenticatedRequest(`/questions${queryString}`, {
    method: 'GET'
  });
};

/**
 * Room-scoped question APIs
 */
export const addRoomQuestion = async (roomId, questionData) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/questions`, {
    method: 'POST',
    body: JSON.stringify(questionData)
  });
};

export const updateRoomQuestion = async (roomId, questionData) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/questions`, {
    method: 'PUT',
    body: JSON.stringify(questionData)
  });
};

export const getRoomQuestions = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/questions`, { method: 'GET' });
};

/**
 * Room status and controls
 */
export const getRoomStatus = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/status`, { method: 'GET' });
};

export const startRoomQuiz = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/start`, { method: 'POST' });
};

export const saveRoomAnswer = async (roomId, { questionId, selectedAnswer, timeTakenMs }) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/answers`, {
    method: 'POST',
    body: JSON.stringify({ questionId, selectedAnswer, timeTakenMs })
  });
};

export const getRoomResults = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/results`, { method: 'GET' });
};

export const getRoomLeaderboard = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/leaderboard`, { method: 'GET' });
};

export const pingPresence = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/presence`, { method: 'POST' });
};

/**
 * Mark quiz finished for current user and email score
 */
export const finishRoomAttempt = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/finish`, { method: 'POST' });
};

/**
 * Get current user's attempt for this room/round
 */
export const getMyAttempt = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/my`, { method: 'GET' });
};

/**
 * Allow reattempt by clearing current-round responses for this user
 */
export const reattemptRoom = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/reattempt`, { method: 'POST' });
};

/**
 * Get room attendees (Admins only)
 */
export const getRoomAttendees = async (roomId) => {
  const rid = encodeURIComponent(roomId);
  return makeAuthenticatedRequest(`/rooms/${rid}/attendees`, { method: 'GET' });
};

/**
 * Logout current user
 */
export const logoutUser = () => {
  if (typeof window.AmazonCognitoIdentity === 'undefined') {
    return;
  }

  const poolData = {
    UserPoolId: import.meta.env.VITE_USER_POOL_ID || "YOUR_USER_POOL_ID",
    ClientId: import.meta.env.VITE_APP_CLIENT_ID || "YOUR_APP_CLIENT_ID"
  };

  const userPool = new window.AmazonCognitoIdentity.CognitoUserPool(poolData);
  const cognitoUser = userPool.getCurrentUser();

  if (cognitoUser) {
    cognitoUser.signOut();
  }
};

/**
 * Get current user info
 */
export const getCurrentUser = async () => {
  if (typeof window.AmazonCognitoIdentity === 'undefined') {
    return null;
  }

  const poolData = {
    UserPoolId: import.meta.env.VITE_USER_POOL_ID || "YOUR_USER_POOL_ID",
    ClientId: import.meta.env.VITE_APP_CLIENT_ID || "YOUR_APP_CLIENT_ID"
  };

  const userPool = new window.AmazonCognitoIdentity.CognitoUserPool(poolData);
  const cognitoUser = userPool.getCurrentUser();

  if (!cognitoUser) {
    return null;
  }

  return new Promise((resolve, reject) => {
    cognitoUser.getSession((err, session) => {
      if (err) {
        reject(err);
        return;
      }

      if (!session.isValid()) {
        resolve(null);
        return;
      }

      cognitoUser.getUserAttributes((err, attributes) => {
        if (err) {
          reject(err);
          return;
        }

        const userInfo = {};
        attributes.forEach(attr => {
          userInfo[attr.Name] = attr.Value;
        });

        const groups = session.getIdToken().payload['cognito:groups'] || [];
        userInfo.groups = groups;
        userInfo.username = cognitoUser.getUsername();

        resolve(userInfo);
      });
    });
  });
};
