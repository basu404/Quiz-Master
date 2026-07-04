import { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { getRoomQuestions, getRoomStatus, saveRoomAnswer, getRoomLeaderboard, getCurrentUser, pingPresence, finishRoomAttempt, getMyAttempt, reattemptRoom } from '../services/api';

export default function RoomQuiz() {
  const { roomId } = useParams();
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState(null);
  const [quizStarted, setQuizStarted] = useState(false);
  const [startedAt, setStartedAt] = useState(null);
  const [polling, setPolling] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [countdown, setCountdown] = useState(10);
  const [selections, setSelections] = useState({}); // questionId -> selected option text
  const [finished, setFinished] = useState(false);
  const [leaderboard, setLeaderboard] = useState([]);
  const [lbError, setLbError] = useState(null);
  const [currentUserId, setCurrentUserId] = useState(null);
  const submitLockRef = useRef(false);
  const selectionsRef = useRef({});

  useEffect(() => {
  let intervalId;
    const loadStatusThenQuestions = async () => {
      try {
        // fetch current user once (for highlighting in leaderboard)
        try {
          const u = await getCurrentUser();
          if (u && (u.sub || u.user_id || u.username)) {
            setCurrentUserId(u.sub || u.user_id || u.username);
          }
        } catch {}

        const status = await getRoomStatus(roomId);
        setQuizStarted(!!status.quizStarted);
        setStartedAt(status.startedAt || null);

        if (status.quizStarted) {
          const res = await getRoomQuestions(roomId);
          const qs = res.questions || [];
          setQuestions(qs);
          // Check if user already attempted in this round
          try {
            const my = await getMyAttempt(roomId);
            if (my && my.attempted) {
              // Rehydrate selections from saved answers so results view can highlight
              const sel = {};
              (my.answers || []).forEach(a => { sel[a.questionId] = a.selectedAnswer; });
              selectionsRef.current = sel;
              setSelections(sel);
              setFinished(true);
              setMessage({ type: 'success', text: 'You have already attempted this quiz. Showing your results.' });
              refreshLeaderboard();
              return;
            }
          } catch {}

          if (qs.length > 0) {
            setCurrentIndex(0);
            setCountdown(10);
          }
          // prime leaderboard
          refreshLeaderboard();
        } else {
          setQuestions([]);
          // begin polling
          if (!polling) {
            setPolling(true);
            intervalId = setInterval(async () => {
              try {
                const st = await getRoomStatus(roomId);
                if (st.quizStarted) {
                  clearInterval(intervalId);
                  setQuizStarted(true);
                  setStartedAt(st.startedAt || null);
                  const res2 = await getRoomQuestions(roomId);
                  const qs2 = res2.questions || [];
                  setQuestions(qs2);
                  try {
                    const my2 = await getMyAttempt(roomId);
                    if (my2 && my2.attempted) {
                      const sel2 = {};
                      (my2.answers || []).forEach(a => { sel2[a.questionId] = a.selectedAnswer; });
                      selectionsRef.current = sel2;
                      setSelections(sel2);
                      setFinished(true);
                      setMessage({ type: 'success', text: 'You have already attempted this quiz. Showing your results.' });
                      refreshLeaderboard();
                      setPolling(false);
                      return;
                    }
                  } catch {}
                  if (qs2.length > 0) {
                    setCurrentIndex(0);
                    setCountdown(10);
                  }
                  refreshLeaderboard();
                  setPolling(false);
                }
              } catch {}
            }, 5000);
          }
        }
      } catch (err) {
        setMessage({ type: 'error', text: err.message || 'Failed to load room status' });
      } finally {
        setLoading(false);
      }
    };
    loadStatusThenQuestions();
    return () => intervalId && clearInterval(intervalId);
  }, [roomId]);

  // Countdown and auto-advance logic
  useEffect(() => {
    if (!quizStarted || finished || questions.length === 0) return;
    const q = questions[currentIndex];
    if (!q) return; // guard against out-of-bounds while switching

    setCountdown(10);
    const start = Date.now();
    const tick = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          clearInterval(tick);
          // Auto submit and go next
          if (!submitLockRef.current) {
            submitLockRef.current = true;
            const selected = selections[q.questionId] || null;
            (async () => {
              try {
                const selected = (selectionsRef.current && selectionsRef.current[q.questionId]) || null;
                await saveRoomAnswer(roomId, {
                  questionId: q.questionId,
                  selectedAnswer: selected || '',
                  timeTakenMs: Date.now() - start
                });
                // one-shot refresh to reflect latest scores immediately
                refreshLeaderboard();
              } catch (e) {
                // non-blocking; keep going
                console.error('saveRoomAnswer failed', e);
              } finally {
                goNext();
              }
            })();
          }
        }
        return Math.max(0, c - 1);
      });
    }, 1000);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizStarted, currentIndex, finished, questions.length]);

  // Reset the submit lock when the question index changes
  useEffect(() => {
    submitLockRef.current = false;
  }, [currentIndex, roomId]);

  const handleSelect = (questionId, option) => {
    setSelections((prev) => {
      const next = { ...prev, [questionId]: option };
      selectionsRef.current = next;
      return next;
    });
  };

  const refreshLeaderboard = async () => {
    try {
      const data = await getRoomLeaderboard(roomId);
      setLeaderboard(data.leaderboard || []);
      setLbError(null);
    } catch (e) {
      setLbError(e.message || 'Failed to load leaderboard');
    }
  };

  // Presence heartbeat while on this page
  useEffect(() => {
    let id;
    const beat = async () => {
      try { await pingPresence(roomId); } catch {}
    };
    // ping immediately and then every 10s
    beat();
    id = setInterval(beat, 10000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  // Poll leaderboard while quiz is running
  useEffect(() => {
    if (!quizStarted || finished) return;
    const id = setInterval(() => {
      refreshLeaderboard();
    }, 3000);
    // initial fetch right away
    refreshLeaderboard();
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizStarted, finished, roomId]);

  // Final refresh after finishing
  useEffect(() => {
    if (finished) {
      (async () => {
        try {
          // email my score via backend
          await finishRoomAttempt(roomId);
        } catch (e) {
          // still proceed; intentionally suppress email-related messages on final results page
        } finally {
          refreshLeaderboard();
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  const goNext = () => {
    setCurrentIndex((i) => {
      const next = i + 1;
      if (next < questions.length) {
        return next;
      } else {
        setFinished(true);
        return i; // keep last valid index
      }
    });
  };

  const currentQuestion = (questions && questions.length > 0 && currentIndex < questions.length) ? questions[currentIndex] : null;

  const score = finished
    ? questions.reduce((acc, q) => acc + (selections[q.questionId] === q.correctAnswer ? (q.marks || 0) : 0), 0)
    : 0;

  const onReattempt = async () => {
    try {
      await reattemptRoom(roomId);
      // reset local state and start quiz again
      setSelections({});
      selectionsRef.current = {};
      setFinished(false);
      setMessage({ type: 'success', text: 'You can reattempt now.' });
      if (questions.length > 0) {
        setCurrentIndex(0);
        setCountdown(10);
      } else {
        const res = await getRoomQuestions(roomId);
        const qs = res.questions || [];
        setQuestions(qs);
        if (qs.length > 0) {
          setCurrentIndex(0);
          setCountdown(10);
        }
      }
      refreshLeaderboard();
    } catch (e) {
      setMessage({ type: 'error', text: e.message || 'Could not reattempt.' });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="text-gray-600">Loading questions for room {roomId}…</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between">
          <h1 className="text-xl font-bold text-gray-900">Room {roomId} Quiz</h1>
          <Link to="/join" className="text-sm text-indigo-600 hover:underline">Change room</Link>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 py-6">
        {message && (
          <div className={`mb-4 text-sm px-3 py-2 rounded ${message.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {message.text}
          </div>
        )}
        {!quizStarted ? (
          <div className="bg-white border border-yellow-200 rounded p-6 text-center">
            <div className="text-yellow-700 font-medium mb-2">Quiz hasn’t started yet.</div>
            <div className="text-sm text-gray-600">Waiting for the admin to press Start for room {roomId}. This page will refresh automatically.</div>
          </div>
        ) : questions.length === 0 ? (
          <div className="text-gray-600">No questions available in this room yet.</div>
        ) : !finished ? (
          <div className="min-h-[60vh] grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 flex flex-col items-center justify-center">
              {!currentQuestion ? (
                <div className="text-gray-600">Preparing next question…</div>
              ) : (
                <div className="w-full bg-white border border-gray-200 rounded-lg p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded-full border border-indigo-200">{currentQuestion.questionId}</span>
                      <span className="text-xs bg-green-50 text-green-700 px-2 py-1 rounded-full border border-green-200">{currentQuestion.marks} marks</span>
                    </div>
                    <div className="text-sm font-semibold text-gray-700">Time: <span className={countdown <= 3 ? 'text-red-600' : 'text-indigo-700'}>{countdown}s</span></div>
                  </div>
                  <div className="text-lg font-semibold mb-4">{currentIndex + 1}. {currentQuestion.questionText}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {currentQuestion.options.map((opt, i) => {
                      const checked = selections[currentQuestion.questionId] === opt;
                      return (
                        <label key={i} className={`flex items-center gap-2 p-3 border rounded cursor-pointer ${checked ? 'border-indigo-400 bg-indigo-50' : 'border-gray-200 hover:bg-gray-50'}`}>
                          <input
                            type="radio"
                            name={`q_${currentQuestion.questionId}`}
                            className="accent-indigo-600"
                            checked={checked}
                            onChange={() => handleSelect(currentQuestion.questionId, opt)}
                          />
                          <span>{String.fromCharCode(65 + i)}. {opt}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
            <aside className="lg:col-span-1">
              <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-gray-800">Live Leaderboard</h2>
                  <span className="text-xs text-gray-500">{leaderboard?.length || 0} players</span>
                </div>
                {lbError ? (
                  <div className="text-xs text-red-600">{lbError}</div>
                ) : leaderboard.length === 0 ? (
                  <div className="text-xs text-gray-500">Waiting for first answers…</div>
                ) : (
                  <ul className="divide-y divide-gray-100">
                    {leaderboard.slice(0, 10).map((u, idx) => {
                      const isYou = currentUserId && (u.userId === currentUserId);
                      return (
                        <li key={u.userId || idx} className={`py-2 flex items-center justify-between ${isYou ? 'bg-indigo-50/60 rounded px-2' : ''}`}>
                          <div className="flex items-center gap-2">
                            <span className="w-6 text-xs text-gray-500">{idx + 1}</span>
                            <span className={`text-sm ${isYou ? 'font-bold text-indigo-700' : 'text-gray-800'}`}>{u.displayName || u.userId}</span>
                          </div>
                          <div className="text-sm font-semibold text-gray-700">{u.totalScore}</div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="mt-3 text-[11px] text-gray-500">Updates every 3s</div>
              </div>
            </aside>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto">
            <div className="bg-white border border-gray-200 rounded-lg p-6 mb-6">
              <div className="flex items-center justify-between">
                <div className="text-xl font-bold text-gray-900">Your Score: {score}</div>
                <button onClick={onReattempt} className="text-sm px-3 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700">Reattempt Quiz</button>
              </div>
              <div className="text-sm text-gray-600">Room: {roomId} • Questions: {questions.length}</div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
              <div className="lg:col-span-2"></div>
              <aside className="lg:col-span-1">
                <div className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="text-sm font-semibold text-gray-800">Final Leaderboard</h2>
                    <span className="text-xs text-gray-500">{leaderboard?.length || 0} players</span>
                  </div>
                  {lbError ? (
                    <div className="text-xs text-red-600">{lbError}</div>
                  ) : leaderboard.length === 0 ? (
                    <div className="text-xs text-gray-500">No data</div>
                  ) : (
                    <ul className="divide-y divide-gray-100">
                      {leaderboard.slice(0, 10).map((u, idx) => {
                        const isYou = currentUserId && (u.userId === currentUserId);
                        return (
                          <li key={u.userId || idx} className={`py-2 flex items-center justify-between ${isYou ? 'bg-indigo-50/60 rounded px-2' : ''}`}>
                            <div className="flex items-center gap-2">
                              <span className="w-6 text-xs text-gray-500">{idx + 1}</span>
                              <span className={`text-sm ${isYou ? 'font-bold text-indigo-700' : 'text-gray-800'}`}>{u.displayName || u.userId}</span>
                            </div>
                            <div className="text-sm font-semibold text-gray-700">{u.totalScore}</div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </aside>
            </div>
            <div className="space-y-4">
              {questions.map((q, idx) => {
                const selected = selections[q.questionId];
                const correct = q.correctAnswer;
                const isCorrect = selected === correct;
                return (
                  <div key={q.questionId} className="bg-white border border-gray-200 rounded-lg p-4">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs bg-indigo-50 text-indigo-700 px-2 py-1 rounded-full border border-indigo-200">{q.questionId}</span>
                      <span className={`text-xs px-2 py-1 rounded-full border ${isCorrect ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>{isCorrect ? 'Correct' : 'Wrong'}</span>
                    </div>
                    <div className="font-semibold mb-3">{idx + 1}. {q.questionText}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, i) => {
                        const isSelected = selected === opt;
                        const isRight = correct === opt;
                        const cls = isRight
                          ? 'bg-green-50 border-green-300'
                          : isSelected
                            ? 'bg-red-50 border-red-300'
                            : 'bg-gray-50 border-gray-200';
                        return (
                          <div key={i} className={`p-2 rounded-lg border ${cls}`}>
                            {String.fromCharCode(65 + i)}. {opt}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
