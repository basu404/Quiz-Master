import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { isUserAdmin, getCurrentUser, logoutUser, getQuestions, addQuestion, updateQuestion, createRoom, addRoomQuestion, getRoomQuestions, getRoomAttendees, getRoomStatus, startRoomQuiz, getRoomResults } from '../services/api';
import { Shield, Plus, Edit, List, LogOut, User, AlertCircle, CheckCircle, X } from 'lucide-react';
import { Alert } from 'flowbite-react';

export default function AdminDashboard() {
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [userInfo, setUserInfo] = useState(null);
  const [activeTab, setActiveTab] = useState('list');
  const [activeRoomId, setActiveRoomId] = useState('');
  const [questions, setQuestions] = useState([]);
  const [message, setMessage] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [attendeesLoading, setAttendeesLoading] = useState(false);
  const [roomStatus, setRoomStatus] = useState({ loading: false, started: false, startedAt: null });
  const [results, setResults] = useState([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const navigate = useNavigate();

  // Add Question Form State
  const [addForm, setAddForm] = useState({
    questionId: '',
    questionText: '',
    options: ['', '', '', ''],
    correctAnswer: '',
    marks: ''
  });

  // Update Question Form State
  const [updateForm, setUpdateForm] = useState({
    questionId: '',
    questionText: '',
    options: ['', '', '', ''],
    correctAnswer: '',
    marks: ''
  });

  const [selectedQuestion, setSelectedQuestion] = useState(null);

  // Create Room form state
  const [roomForm, setRoomForm] = useState({
    roomId: '',
    roomName: '',
    password: ''
  });

  useEffect(() => {
    checkAdminAccess();
  }, []);

  // Temporarily disabled - uncomment when GET method is set up
  // useEffect(() => {
  //   if (activeTab === 'list' && isAdmin) {
  //     fetchQuestions();
  //   }
  // }, [activeTab, isAdmin]);

  const checkAdminAccess = async () => {
    try {
      const admin = await isUserAdmin();
      const user = await getCurrentUser();
      
      if (!admin) {
        setMessage({ type: 'error', text: 'Access Denied: You must be in the Admins group. Redirecting to room join…' });
        setTimeout(() => navigate('/join'), 1200);
        return;
      }

      setIsAdmin(true);
      setUserInfo(user);
    } catch (error) {
      console.error('Auth check failed:', error);
      setMessage({ type: 'error', text: 'Authentication required. Please log in.' });
      setTimeout(() => navigate('/'), 3000);
    } finally {
      setLoading(false);
    }
  };

  const fetchQuestions = async () => {
    try {
      let response;
      if (activeRoomId) {
        response = await getRoomQuestions(activeRoomId);
      } else {
        response = await getQuestions();
      }
      setQuestions(response.questions || []);
      setMessage({ type: 'success', text: `${response.count} questions loaded successfully` });
    } catch (error) {
      setMessage({ type: 'error', text: `Failed to fetch questions: ${error.message}` });
    }
  };

  const handleCreateRoom = async (e) => {
    e.preventDefault();
    if (!roomForm.roomId || !roomForm.password) {
      setMessage({ type: 'error', text: 'roomId and password are required' });
      return;
    }
    try {
      const res = await createRoom({
        roomId: roomForm.roomId.trim(),
        roomName: roomForm.roomName.trim() || roomForm.roomId.trim(),
        password: roomForm.password
      });
      setMessage({ type: 'success', text: `Room ${res.room.roomId} created` });
      setActiveRoomId(res.room.roomId);
      setRoomForm({ roomId: '', roomName: '', password: '' });
    } catch (err) {
      setMessage({ type: 'error', text: `Failed to create room: ${err.message}` });
    }
  };

  const fetchAttendees = async () => {
    if (!activeRoomId) {
      setMessage({ type: 'error', text: 'Set an active room to view attendees' });
      return;
    }
    try {
      setAttendeesLoading(true);
      const res = await getRoomAttendees(activeRoomId);
      setAttendees(res.attendees || []);
      setMessage({ type: 'success', text: `${res.count || 0} attendee(s) loaded for room ${activeRoomId}` });
    } catch (err) {
      setMessage({ type: 'error', text: `Failed to load attendees: ${err.message}` });
    } finally {
      setAttendeesLoading(false);
    }
  };

  const fetchRoomStatus = async () => {
    if (!activeRoomId) {
      setRoomStatus({ loading: false, started: false, startedAt: null });
      return;
    }
    try {
      setRoomStatus(s => ({ ...s, loading: true }));
      const res = await getRoomStatus(activeRoomId);
      setRoomStatus({ loading: false, started: !!res.quizStarted, startedAt: res.startedAt || null });
    } catch (err) {
      setMessage({ type: 'error', text: `Failed to get status: ${err.message}` });
      setRoomStatus({ loading: false, started: false, startedAt: null });
    }
  };

  const fetchResults = async () => {
    if (!activeRoomId) {
      setMessage({ type: 'error', text: 'Set an active room to load results' });
      return;
    }
    try {
      setResultsLoading(true);
      const res = await getRoomResults(activeRoomId);
      setResults(res.results || []);
      setMessage({ type: 'success', text: `Loaded results for ${res.count || 0} participant(s)` });
    } catch (err) {
      setMessage({ type: 'error', text: `Failed to load results: ${err.message}` });
    } finally {
      setResultsLoading(false);
    }
  };

  useEffect(() => {
    // auto-load status when a room is selected
    if (activeRoomId) fetchRoomStatus();
  }, [activeRoomId]);

  const handleAddQuestion = async (e) => {
    e.preventDefault();
    
    // Validation
    if (!addForm.questionId || !addForm.questionText || !addForm.correctAnswer || !addForm.marks) {
      setMessage({ type: 'error', text: 'Please fill in all required fields' });
      return;
    }

    const filledOptions = addForm.options.filter(opt => opt.trim() !== '');
    if (filledOptions.length < 2) {
      setMessage({ type: 'error', text: 'Please provide at least 2 options' });
      return;
    }

    if (!filledOptions.includes(addForm.correctAnswer)) {
      setMessage({ type: 'error', text: 'Correct answer must be one of the options' });
      return;
    }

    try {
      const questionData = {
        ...addForm,
        options: filledOptions,
        marks: Number(addForm.marks)
      };

      if (activeRoomId) {
        await addRoomQuestion(activeRoomId, questionData);
        setMessage({ type: 'success', text: `Question added to room ${activeRoomId}!` });
      } else {
        await addQuestion(questionData);
        setMessage({ type: 'success', text: 'Question added successfully!' });
      }
      
      // Reset form
      setAddForm({
        questionId: '',
        questionText: '',
        options: ['', '', '', ''],
        correctAnswer: '',
        marks: ''
      });

      // Refresh list
      if (activeTab === 'list') {
        fetchQuestions();
      }
    } catch (error) {
      setMessage({ type: 'error', text: `Failed to add question: ${error.message}` });
    }
  };

  const handleUpdateQuestion = async (e) => {
    e.preventDefault();

    if (!updateForm.questionId) {
      setMessage({ type: 'error', text: 'Question ID is required' });
      return;
    }

    // Build update payload with only changed fields
    const updatePayload = { questionId: updateForm.questionId };
    
    if (updateForm.questionText) updatePayload.questionText = updateForm.questionText;
    if (updateForm.correctAnswer) updatePayload.correctAnswer = updateForm.correctAnswer;
    if (updateForm.marks) updatePayload.marks = Number(updateForm.marks);
    
    const filledOptions = updateForm.options.filter(opt => opt.trim() !== '');
    if (filledOptions.length > 0) {
      updatePayload.options = filledOptions;
      
      // Validate correctAnswer is in options if both provided
      if (updatePayload.correctAnswer && !filledOptions.includes(updatePayload.correctAnswer)) {
        setMessage({ type: 'error', text: 'Correct answer must be one of the options' });
        return;
      }
    }

    if (Object.keys(updatePayload).length === 1) {
      setMessage({ type: 'error', text: 'Please provide at least one field to update' });
      return;
    }

    try {
      await updateQuestion(updatePayload);
      setMessage({ type: 'success', text: 'Question updated successfully!' });
      
      // Reset form
      setUpdateForm({
        questionId: '',
        questionText: '',
        options: ['', '', '', ''],
        correctAnswer: '',
        marks: ''
      });
      setSelectedQuestion(null);

      // Refresh list
      if (activeTab === 'list') {
        fetchQuestions();
      }
    } catch (error) {
      setMessage({ type: 'error', text: `Failed to update question: ${error.message}` });
    }
  };

  const handleEditQuestion = (question) => {
    setSelectedQuestion(question);
    setUpdateForm({
      questionId: question.questionId,
      questionText: question.questionText || '',
      options: [...question.options, '', '', '', ''].slice(0, 4),
      correctAnswer: question.correctAnswer || '',
      marks: question.marks?.toString() || ''
    });
    setActiveTab('update');
  };

  const handleLogout = () => {
    logoutUser();
    navigate('/');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">Verifying admin access...</p>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-xl shadow-lg p-8 max-w-md w-full text-center">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-800 mb-2">Access Denied</h2>
          <p className="text-gray-600">You must be in the Admins group to access this page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="bg-indigo-600 p-2 rounded-lg">
                <Shield className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-gray-900">Admin Dashboard</h1>
                <p className="text-sm text-gray-500">Quiz Question Management</p>
              </div>
            </div>
            
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="flex items-center gap-2 text-sm">
                  <User className="w-4 h-4 text-gray-400" />
                  <span className="font-medium text-gray-700">
                    {userInfo?.name || userInfo?.username || 'Admin'}
                  </span>
                </div>
                <p className="text-xs text-gray-500">{userInfo?.email}</p>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Message Alert */}
      {message && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-4">
          <Alert
            color={message.type === 'success' ? 'success' : 'failure'}
            onDismiss={() => setMessage(null)}
            icon={message.type === 'success' ? CheckCircle : AlertCircle}
          >
            {message.text}
          </Alert>
        </div>
      )}

      {/* Tabs */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6">
        <div className="bg-white rounded-lg shadow-sm p-1 inline-flex gap-1">
          <button
            onClick={() => setActiveTab('list')}
            className={`flex items-center gap-2 px-6 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'list'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <List className="w-5 h-5" />
            Questions List
          </button>
          <button
            onClick={() => setActiveTab('rooms')}
            className={`flex items-center gap-2 px-6 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'rooms'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Shield className="w-5 h-5" />
            Rooms
          </button>
          <button
            onClick={() => setActiveTab('add')}
            className={`flex items-center gap-2 px-6 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'add'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Plus className="w-5 h-5" />
            Add Question
          </button>
          <button
            onClick={() => setActiveTab('update')}
            className={`flex items-center gap-2 px-6 py-3 rounded-lg font-medium transition-all ${
              activeTab === 'update'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'text-gray-600 hover:bg-gray-100'
            }`}
          >
            <Edit className="w-5 h-5" />
            Update Question
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Rooms Tab */}
        {activeTab === 'rooms' && (
          <div className="bg-white rounded-xl shadow-sm p-6 max-w-3xl">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Manage Rooms</h2>
            <div className="space-y-8">
              <div>
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Set Active Room</h3>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={activeRoomId}
                    onChange={(e) => setActiveRoomId(e.target.value)}
                    className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    placeholder="Enter roomId to target (optional)"
                  />
                  <button
                    onClick={() => setMessage({ type: 'success', text: activeRoomId ? `Target room set to ${activeRoomId}` : 'Cleared active room'})}
                    className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700"
                  >
                    Save
                  </button>
                  {activeRoomId && (
                    <button onClick={() => setActiveRoomId('')} className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200">Clear</button>
                  )}
                </div>
                {activeRoomId && (
                  <p className="text-xs text-gray-500 mt-2">Add/Fetch actions will now target room <span className="font-semibold">{activeRoomId}</span>.</p>
                )}
              </div>

              <div>
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Create New Room (Admins)</h3>
                <form onSubmit={handleCreateRoom} className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Room ID *</label>
                      <input
                        type="text"
                        value={roomForm.roomId}
                        onChange={(e) => setRoomForm({ ...roomForm, roomId: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                        placeholder="e.g., room123"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Room Name</label>
                      <input
                        type="text"
                        value={roomForm.roomName}
                        onChange={(e) => setRoomForm({ ...roomForm, roomName: e.target.value })}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                        placeholder="Algebra Quiz"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">Room Password *</label>
                    <input
                      type="password"
                      value={roomForm.password}
                      onChange={(e) => setRoomForm({ ...roomForm, password: e.target.value })}
                      className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                      placeholder="Enter a secure password"
                      required
                    />
                  </div>
                  <button type="submit" className="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">Create Room</button>
                </form>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Quiz Status & Control</h3>
                <div className="flex items-center gap-3 mb-3">
                  <span className={`text-xs px-2 py-1 rounded-full border ${roomStatus.started ? 'bg-green-50 text-green-700 border-green-200' : 'bg-yellow-50 text-yellow-700 border-yellow-200'}`}>
                    {roomStatus.started ? 'Started' : 'Not started'}
                  </span>
                  {roomStatus.startedAt && (
                    <span className="text-xs text-gray-500">Started at: {new Date(roomStatus.startedAt).toLocaleString()}</span>
                  )}
                  <button onClick={fetchRoomStatus} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded">Refresh Status</button>
                </div>
                <button
                  onClick={async () => {
                    if (!activeRoomId) {
                      setMessage({ type: 'error', text: 'Set an active room first' });
                      return;
                    }
                    try {
                      await startRoomQuiz(activeRoomId);
                      setMessage({ type: 'success', text: `Quiz started for room ${activeRoomId}` });
                      fetchRoomStatus();
                    } catch (err) {
                      setMessage({ type: 'error', text: `Failed to start quiz: ${err.message}` });
                    }
                  }}
                  disabled={!activeRoomId || roomStatus.loading || roomStatus.started}
                  className={`px-4 py-2 text-white rounded ${!activeRoomId || roomStatus.started ? 'bg-indigo-300' : 'bg-indigo-600 hover:bg-indigo-700'}`}
                >
                  Start Quiz
                </button>
              </div>

              

              <div>
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Results</h3>
                <div className="flex items-center gap-3 mb-3">
                  <button
                    onClick={fetchResults}
                    disabled={!activeRoomId || resultsLoading}
                    className={`px-4 py-2 rounded-lg text-white ${resultsLoading ? 'bg-indigo-300' : 'bg-indigo-600 hover:bg-indigo-700'}`}
                  >
                    {resultsLoading ? 'Loading…' : 'Load Results'}
                  </button>
                  {!activeRoomId && (
                    <span className="text-sm text-gray-500">Set an active room to load results</span>
                  )}
                </div>
                {results.length > 0 ? (
                  <div className="overflow-x-auto border border-gray-200 rounded-lg">
                    <table className="min-w-full text-sm">
                      <thead className="bg-gray-50 text-gray-700">
                        <tr>
                          <th className="px-3 py-2 text-left">Name</th>
                          <th className="px-3 py-2 text-left">Email</th>
                          <th className="px-3 py-2 text-left">Username</th>
                          <th className="px-3 py-2 text-right">Score</th>
                          <th className="px-3 py-2 text-right">Answered</th>
                        </tr>
                      </thead>
                      <tbody>
                        {results.map((r) => (
                          <tr key={r.userId} className="border-t">
                            <td className="px-3 py-2">{r.name || r.username || r.email || r.userId}</td>
                            <td className="px-3 py-2">{r.email || '—'}</td>
                            <td className="px-3 py-2">{r.username || '—'}</td>
                            <td className="px-3 py-2 text-right font-semibold">{r.totalScore}</td>
                            <td className="px-3 py-2 text-right">{r.totalQuestions}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">No results loaded yet.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Questions List Tab */}
        {activeTab === 'list' && (
          <div className="bg-white rounded-xl shadow-sm p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-900">{activeRoomId ? `Room ${activeRoomId} Questions` : 'All Questions'} ({questions.length})</h2>
              <button
                onClick={fetchQuestions}
                className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors"
              >
                Refresh
              </button>
            </div>

            {questions.length === 0 ? (
              <div className="text-center py-12">
                <List className="w-16 h-16 text-gray-300 mx-auto mb-4" />
                <p className="text-gray-500">No questions found. Add your first question!</p>
              </div>
            ) : (
              <div className="space-y-4">
                {questions.map((question, index) => (
                  <div
                    key={question.questionId}
                    className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <span className="bg-indigo-100 text-indigo-700 px-3 py-1 rounded-full text-sm font-semibold">
                            {question.questionId}
                          </span>
                          <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full text-sm font-semibold">
                            {question.marks} marks
                          </span>
                        </div>
                        <h3 className="text-lg font-semibold text-gray-900 mb-3">
                          {index + 1}. {question.questionText}
                        </h3>
                        <div className="grid grid-cols-2 gap-2 mb-3">
                          {question.options.map((option, idx) => (
                            <div
                              key={idx}
                              className={`p-2 rounded-lg border ${
                                option === question.correctAnswer
                                  ? 'bg-green-50 border-green-300 font-medium'
                                  : 'bg-gray-50 border-gray-200'
                              }`}
                            >
                              {String.fromCharCode(65 + idx)}. {option}
                              {option === question.correctAnswer && (
                                <CheckCircle className="w-4 h-4 text-green-600 inline ml-2" />
                              )}
                            </div>
                          ))}
                        </div>
                        <div className="text-xs text-gray-500">
                          Created: {new Date(question.createdAt).toLocaleString()}
                          {question.updatedAt !== question.createdAt && (
                            <> • Updated: {new Date(question.updatedAt).toLocaleString()}</>
                          )}
                        </div>
                      </div>
                      <button
                        onClick={() => handleEditQuestion(question)}
                        className="ml-4 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg transition-colors flex items-center gap-2"
                      >
                        <Edit className="w-4 h-4" />
                        Edit
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Add Question Tab */}
        {activeTab === 'add' && (
          <div className="bg-white rounded-xl shadow-sm p-6 max-w-3xl">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-gray-900">Add New Question</h2>
              <span className="text-xs bg-indigo-50 text-indigo-700 px-3 py-1 rounded-full border border-indigo-200">
                Target: {activeRoomId ? `Room ${activeRoomId}` : 'Global'}
              </span>
            </div>
            <form onSubmit={handleAddQuestion} className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Question ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={addForm.questionId}
                    onChange={(e) => setAddForm({ ...addForm, questionId: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    placeholder="e.g., q001"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Marks <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    value={addForm.marks}
                    onChange={(e) => setAddForm({ ...addForm, marks: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    placeholder="10"
                    min="1"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Question Text <span className="text-red-500">*</span>
                </label>
                <textarea
                  value={addForm.questionText}
                  onChange={(e) => setAddForm({ ...addForm, questionText: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  rows="3"
                  placeholder="Enter your question here..."
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Options <span className="text-red-500">*</span> <span className="text-gray-500 text-xs">(At least 2 required)</span>
                </label>
                <div className="space-y-2">
                  {addForm.options.map((option, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-gray-600 font-medium">{String.fromCharCode(65 + idx)}.</span>
                      <input
                        type="text"
                        value={option}
                        onChange={(e) => {
                          const newOptions = [...addForm.options];
                          newOptions[idx] = e.target.value;
                          setAddForm({ ...addForm, options: newOptions });
                        }}
                        className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                        placeholder={`Option ${idx + 1}`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Correct Answer <span className="text-red-500">*</span>
                </label>
                <select
                  value={addForm.correctAnswer}
                  onChange={(e) => setAddForm({ ...addForm, correctAnswer: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  required
                >
                  <option value="">Select correct answer</option>
                  {addForm.options.filter(opt => opt.trim() !== '').map((option, idx) => (
                    <option key={idx} value={option}>
                      {String.fromCharCode(65 + idx)}. {option}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="submit"
                  className="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-semibold"
                >
                  Add Question
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddForm({
                      questionId: '',
                      questionText: '',
                      options: ['', '', '', ''],
                      correctAnswer: '',
                      marks: ''
                    });
                  }}
                  className="px-6 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-semibold"
                >
                  Clear Form
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Update Question Tab */}
        {activeTab === 'update' && (
          <div className="bg-white rounded-xl shadow-sm p-6 max-w-3xl">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Update Existing Question</h2>
            {selectedQuestion && (
              <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-blue-800 font-medium mb-1">Editing: {selectedQuestion.questionId}</p>
                    <p className="text-sm text-blue-700">{selectedQuestion.questionText}</p>
                  </div>
                  <button
                    onClick={() => {
                      setSelectedQuestion(null);
                      setUpdateForm({
                        questionId: '',
                        questionText: '',
                        options: ['', '', '', ''],
                        correctAnswer: '',
                        marks: ''
                      });
                    }}
                    className="ml-4 text-blue-600 hover:text-blue-800"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            )}
            <form onSubmit={handleUpdateQuestion} className="space-y-6">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Question ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={updateForm.questionId}
                    onChange={(e) => setUpdateForm({ ...updateForm, questionId: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    placeholder="e.g., q001"
                    required
                    disabled={!!selectedQuestion}
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Marks <span className="text-gray-500 text-xs">(Optional)</span>
                  </label>
                  <input
                    type="number"
                    value={updateForm.marks}
                    onChange={(e) => setUpdateForm({ ...updateForm, marks: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                    placeholder="Leave empty to keep current"
                    min="1"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Question Text <span className="text-gray-500 text-xs">(Optional)</span>
                </label>
                <textarea
                  value={updateForm.questionText}
                  onChange={(e) => setUpdateForm({ ...updateForm, questionText: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                  rows="3"
                  placeholder="Leave empty to keep current"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Options <span className="text-gray-500 text-xs">(Optional - Leave all empty to keep current)</span>
                </label>
                <div className="space-y-2">
                  {updateForm.options.map((option, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-gray-600 font-medium">{String.fromCharCode(65 + idx)}.</span>
                      <input
                        type="text"
                        value={option}
                        onChange={(e) => {
                          const newOptions = [...updateForm.options];
                          newOptions[idx] = e.target.value;
                          setUpdateForm({ ...updateForm, options: newOptions });
                        }}
                        className="flex-1 px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                        placeholder={`Option ${idx + 1}`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Correct Answer <span className="text-gray-500 text-xs">(Optional)</span>
                </label>
                <select
                  value={updateForm.correctAnswer}
                  onChange={(e) => setUpdateForm({ ...updateForm, correctAnswer: e.target.value })}
                  className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:border-transparent"
                >
                  <option value="">Leave empty to keep current</option>
                  {updateForm.options.filter(opt => opt.trim() !== '').map((option, idx) => (
                    <option key={idx} value={option}>
                      {String.fromCharCode(65 + idx)}. {option}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="submit"
                  className="px-6 py-3 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors font-semibold"
                >
                  Update Question
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUpdateForm({
                      questionId: '',
                      questionText: '',
                      options: ['', '', '', ''],
                      correctAnswer: '',
                      marks: ''
                    });
                    setSelectedQuestion(null);
                  }}
                  className="px-6 py-3 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-semibold"
                >
                  Clear Form
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
