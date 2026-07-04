import { useState } from 'react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Brain, Sparkles } from 'lucide-react';
import { getCurrentUserGroups, getCurrentUserToken } from '../services/api';

export default function AuthPage() {
  const navigate = useNavigate();
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [usernameOrEmail, setUsernameOrEmail] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showVerification, setShowVerification] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');

  const initCognito = () => {
    if (typeof window.AmazonCognitoIdentity === 'undefined') {
      console.error('Cognito SDK not loaded');
      return null;
    }

    const poolData = {
      UserPoolId: import.meta.env.VITE_USER_POOL_ID || "YOUR_USER_POOL_ID",
      ClientId: import.meta.env.VITE_APP_CLIENT_ID || "YOUR_APP_CLIENT_ID"
    };

    return new window.AmazonCognitoIdentity.CognitoUserPool(poolData);
  };

  const handleSignup = async () => {
    if (!fullName || !username || !email || !password) {
      alert('Please fill in all fields');
      return;
    }

    setLoading(true);
    const userPool = initCognito();
    if (!userPool) {
      alert('Authentication service not available');
      setLoading(false);
      return;
    }

    const attributeList = [
      new window.AmazonCognitoIdentity.CognitoUserAttribute({
        Name: "email",
        Value: email
      }),
      new window.AmazonCognitoIdentity.CognitoUserAttribute({
        Name: "name",
        Value: fullName
      }),
      new window.AmazonCognitoIdentity.CognitoUserAttribute({
        Name: "preferred_username",
        Value: username
      })
    ];

    userPool.signUp(username, password, attributeList, null, (err, result) => {
      setLoading(false);
      if (err) {
        alert(err.message || JSON.stringify(err));
        return;
      }
      // Show verification form instead of switching to login
      setShowVerification(true);
      alert("Sign-up successful! Check your email for the verification code.");
    });
  };

  const handleLogin = async () => {
    if (!usernameOrEmail || !password) {
      alert('Please fill in all fields');
      return;
    }

    setLoading(true);
    const userPool = initCognito();
    if (!userPool) {
      alert('Authentication service not available');
      setLoading(false);
      return;
    }

    const authDetails = new window.AmazonCognitoIdentity.AuthenticationDetails({
      Username: usernameOrEmail,
      Password: password
    });

    const userData = {
      Username: usernameOrEmail,
      Pool: userPool
    };

    const cognitoUser = new window.AmazonCognitoIdentity.CognitoUser(userData);

    cognitoUser.authenticateUser(authDetails, {
      onSuccess: (result) => {
        setLoading(false);
        const idToken = result.getIdToken();
        const payload = idToken.getPayload ? idToken.getPayload() : idToken.payload;
        const groups = (payload && (payload['cognito:groups'] || [])) || [];

        // Persist a couple of bits for downstream pages (optional)
        try {
          localStorage.setItem('idToken', idToken.getJwtToken());
          if (payload && payload.sub) localStorage.setItem('userSub', payload.sub);
        } catch {}

        // Route based on role: Admins -> /admin, others -> /join
        const path = Array.isArray(groups) && groups.includes('Admins') ? '/admin' : '/join';
        // Prefer a hard navigation in production to bypass any router/cache issues
        if (import.meta.env.PROD) {
          window.location.replace(path);
          return;
        }
        // In dev, use client-side navigation for faster DX, with a hard fallback
        navigate(path);
        setTimeout(() => {
          if (window.location.pathname !== path) {
            window.location.replace(path);
          }
        }, 50);
      },
      onFailure: (err) => {
        setLoading(false);
        alert(err.message || JSON.stringify(err));
      }
    });
  };

  // If already logged in (valid session), auto-redirect on page load
  useEffect(() => {
    let cancelled = false;
    const checkSession = async () => {
      try {
        await getCurrentUserToken();
        const groups = await getCurrentUserGroups();
        const path = Array.isArray(groups) && groups.includes('Admins') ? '/admin' : '/join';
        if (!cancelled) {
          if (import.meta.env.PROD) {
            window.location.replace(path);
            return;
          }
          navigate(path, { replace: true });
          // Fallback hard redirect if needed
          setTimeout(() => {
            if (window.location.pathname !== path) {
              window.location.replace(path);
            }
          }, 50);
        }
      } catch {}
    };
    checkSession();
    return () => { cancelled = true; };
  }, [navigate]);

  const handleVerifyCode = async () => {
    if (!verificationCode) {
      alert('Please enter the verification code');
      return;
    }

    setLoading(true);
    const userPool = initCognito();
    if (!userPool) {
      alert('Authentication service not available');
      setLoading(false);
      return;
    }

    const userData = {
      Username: username,
      Pool: userPool
    };

    const cognitoUser = new window.AmazonCognitoIdentity.CognitoUser(userData);

    cognitoUser.confirmRegistration(verificationCode, true, (err, result) => {
      setLoading(false);
      if (err) {
        alert(err.message || JSON.stringify(err));
        return;
      }
      alert('Account verified successfully! You can now log in.');
      setShowVerification(false);
      setIsLogin(true);
      setVerificationCode('');
    });
  };

  const handleSubmit = () => {
    if (isLogin) {
      handleLogin();
    } else {
      handleSignup();
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-500 via-purple-500 to-pink-500 flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-10 w-72 h-72 bg-white opacity-10 rounded-full blur-3xl animate-pulse"></div>
        <div className="absolute bottom-20 right-10 w-96 h-96 bg-yellow-300 opacity-10 rounded-full blur-3xl animate-pulse" style={{animationDelay: '1s'}}></div>
        <div className="absolute top-1/2 left-1/2 w-80 h-80 bg-blue-300 opacity-10 rounded-full blur-3xl animate-pulse" style={{animationDelay: '2s'}}></div>
      </div>

      <div className="relative z-10 w-full max-w-md">
        <div className="bg-white bg-opacity-95 backdrop-blur-xl rounded-3xl shadow-2xl p-8 border border-white border-opacity-20">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl mb-4 shadow-lg">
              <Brain className="w-8 h-8 text-white" />
            </div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-indigo-600 to-purple-600 bg-clip-text text-transparent mb-2">
              Quiz Master
            </h1>
            <p className="text-gray-600 flex items-center justify-center gap-1">
              <Sparkles className="w-4 h-4" />
              {showVerification ? 'Verify your account' : 'Test your knowledge'}
            </p>
          </div>

          {showVerification ? (
            // Verification Code Form
            <div className="space-y-5">
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 mb-4">
                <p className="text-sm text-indigo-800">
                  We've sent a verification code to <strong>{email}</strong>. 
                  Please check your email and enter the code below.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Verification Code
                </label>
                <input
                  type="text"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleVerifyCode()}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all text-center text-lg tracking-wider"
                  placeholder="Enter 6-digit code"
                  maxLength="6"
                />
              </div>

              <button
                onClick={handleVerifyCode}
                disabled={loading}
                className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transform hover:scale-[1.02] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
              >
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    Verifying...
                  </span>
                ) : (
                  <span>Verify Account</span>
                )}
              </button>

              <div className="text-center">
                <button
                  onClick={() => {
                    setShowVerification(false);
                    setVerificationCode('');
                  }}
                  className="text-sm text-gray-600 hover:text-gray-800"
                >
                  ← Back to sign up
                </button>
              </div>
            </div>
          ) : (
            // Login/Signup Form
            <>
            <div className="flex bg-gray-100 rounded-xl p-1 mb-6">
            <button
              onClick={() => setIsLogin(true)}
              className={`flex-1 py-2.5 rounded-lg font-semibold transition-all duration-300 ${
                isLogin
                  ? 'bg-white shadow-md text-indigo-600'
                  : 'text-gray-600 hover:text-gray-800'
              }`}
            >
              Login
            </button>
            <button
              onClick={() => setIsLogin(false)}
              className={`flex-1 py-2.5 rounded-lg font-semibold transition-all duration-300 ${
                !isLogin
                  ? 'bg-white shadow-md text-indigo-600'
                  : 'text-gray-600 hover:text-gray-800'
              }`}
            >
              Sign Up
            </button>
          </div>

          <div className="space-y-5">
            {!isLogin && (
              <>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Full Name
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSubmit()}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                    placeholder="John Doe"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Username
                  </label>
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSubmit()}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                    placeholder="johndoe"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Email
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyPress={(e) => e.key === 'Enter' && handleSubmit()}
                    className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                    placeholder="you@example.com"
                  />
                </div>
              </>
            )}

            {isLogin && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Username or Email
                </label>
                <input
                  type="text"
                  value={usernameOrEmail}
                  onChange={(e) => setUsernameOrEmail(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleSubmit()}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all"
                  placeholder="johndoe or you@example.com"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyPress={(e) => e.key === 'Enter' && handleSubmit()}
                  className="w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition-all pr-12"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showPassword ? (
                    <EyeOff className="w-5 h-5" />
                  ) : (
                    <Eye className="w-5 h-5" />
                  )}
                </button>
              </div>
            </div>

            {isLogin && (
              <div className="flex items-center justify-between text-sm">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded border-gray-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span className="text-gray-600">Remember me</span>
                </label>
                <a href="#" className="text-indigo-600 hover:text-indigo-700 font-medium">
                  Forgot password?
                </a>
              </div>
            )}

            <button
              onClick={handleSubmit}
              disabled={loading}
              className="w-full py-3.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-semibold rounded-xl shadow-lg hover:shadow-xl transform hover:scale-[1.02] transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  Processing...
                </span>
              ) : (
                <span>{isLogin ? 'Login' : 'Create Account'}</span>
              )}
            </button>
          </div>

          <div className="mt-6 text-center text-sm text-gray-600">
            {isLogin ? (
              <p>
                Don't have an account?{' '}
                <button
                  onClick={() => setIsLogin(false)}
                  className="text-indigo-600 hover:text-indigo-700 font-semibold"
                >
                  Sign up
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  onClick={() => setIsLogin(true)}
                  className="text-indigo-600 hover:text-indigo-700 font-semibold"
                >
                  Login
                </button>
              </p>
            )}
          </div>
          </>
          )}
        </div>

        <div className="text-center mt-6 text-white text-sm opacity-80">
          Secure authentication powered by AWS Cognito
        </div>
      </div>
    </div>
  );
}