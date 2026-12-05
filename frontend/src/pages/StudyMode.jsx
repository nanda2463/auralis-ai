import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import Navbar from '../components/Navbar';
import EmotionalBackground from '../components/EmotionalBackground';
import StudyResourcePanel from '../components/StudyResourcePanel';
import StudyChatInline from './StudyChatInline.jsx';
import {
  BookOpen,
  FileText,
  Target,
  RefreshCw,
  Lightbulb,
  PenLine,
  HelpCircle,
  Calendar,
  Clock,
  MessageSquare,
} from 'lucide-react';

const TABS = [
  { id: 'ask', label: 'Ask Notes', icon: BookOpen, resource: true },
  { id: 'from-notes', label: 'Summarize', icon: FileText, resource: true },
  { id: 'from-quiz', label: 'File Quiz', icon: Target, resource: true },
  { id: 'revision', label: 'Revision', icon: RefreshCw, resource: true },
  { id: 'doubt', label: 'Doubt Solver', icon: Lightbulb },
  { id: 'notes', label: 'Quick Notes', icon: PenLine },
  { id: 'quiz', label: 'Quick Quiz', icon: HelpCircle },
  { id: 'planner', label: 'Exam Plan', icon: Calendar },
  { id: 'focus', label: 'Timer', icon: Clock },
  { id: 'chat-ai', label: 'Study Chat', icon: MessageSquare },
];

const RESOURCE_TABS = new Set(['ask', 'from-notes', 'from-quiz', 'revision']);

const StudyMode = () => {
  const [activeTab, setActiveTab] = useState('ask');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedResourceIds, setSelectedResourceIds] = useState([]);

  // Resource-based (Gemini + uploads)
  const [askQuestion, setAskQuestion] = useState('');
  const [askResult, setAskResult] = useState(null);
  const [fromNotesTopic, setFromNotesTopic] = useState('');
  const [fromNotesResult, setFromNotesResult] = useState(null);
  const [fromQuizData, setFromQuizData] = useState(null);
  const [fromQuizSessionId, setFromQuizSessionId] = useState(null);
  const [fromAnswers, setFromAnswers] = useState({});
  const [fromQuizSubmitted, setFromQuizSubmitted] = useState(false);
  const [fromQuizGraded, setFromQuizGraded] = useState(null);
  const [revisionResult, setRevisionResult] = useState(null);

  // Doubt solver
  const [question, setQuestion] = useState('');
  const [doubtResult, setDoubtResult] = useState(null);

  // Notes
  const [notesInput, setNotesInput] = useState('');
  const [notesTopic, setNotesTopic] = useState('');
  const [notesResult, setNotesResult] = useState(null);

  // Quiz
  const [quizTopic, setQuizTopic] = useState('');
  const [quizData, setQuizData] = useState(null);
  const [quizSessionId, setQuizSessionId] = useState(null);
  const [answers, setAnswers] = useState({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizGraded, setQuizGraded] = useState(null);

  // Planner
  const [examDate, setExamDate] = useState('');
  const [subjects, setSubjects] = useState('');
  const [hoursPerDay, setHoursPerDay] = useState(2);
  const [plan, setPlan] = useState(null);

  // Study focus
  const [focusTopic, setFocusTopic] = useState('');
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [focusRemaining, setFocusRemaining] = useState(25 * 60);
  const [focusSessionId, setFocusSessionId] = useState(null);
  const [focusRunning, setFocusRunning] = useState(false);
  const focusInterval = useRef(null);

  useEffect(() => {
    return () => clearInterval(focusInterval.current);
  }, []);

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const resourcePayload = () => ({
    resourceIds: selectedResourceIds.length ? selectedResourceIds : undefined,
  });

  const handleAskResources = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/resources/ask', {
        question: askQuestion,
        ...resourcePayload(),
      });
      setAskResult(res.data.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to get answer');
    }
    setLoading(false);
  };

  const handleFromNotes = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/resources/notes', {
        topic: fromNotesTopic,
        ...resourcePayload(),
      });
      setFromNotesResult(res.data.data.result);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate notes');
    }
    setLoading(false);
  };

  const handleFromQuizGenerate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setFromQuizSubmitted(false);
    setFromQuizGraded(null);
    setFromAnswers({});
    try {
      const res = await axios.post('/api/study/resources/quiz', {
        count: 5,
        ...resourcePayload(),
      });
      setFromQuizData(res.data.data.quiz);
      setFromQuizSessionId(res.data.data.sessionId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate quiz');
    }
    setLoading(false);
  };

  const handleFromQuizSubmit = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/resources/quiz/submit', {
        sessionId: fromQuizSessionId,
        answers: fromAnswers,
      });
      setFromQuizGraded(res.data.data.graded);
      setFromQuizSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit quiz');
    }
    setLoading(false);
  };

  const handleRevision = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/resources/revision', resourcePayload());
      setRevisionResult(res.data.data.result);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate revision plan');
    }
    setLoading(false);
  };

  const handleDoubt = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/doubt', { question });
      setDoubtResult(res.data.data.result);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to solve doubt');
    }
    setLoading(false);
  };

  const handleNotes = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/notes', { input: notesInput, topic: notesTopic });
      setNotesResult(res.data.data.result);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate notes');
    }
    setLoading(false);
  };

  const handleQuizGenerate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setQuizSubmitted(false);
    setQuizGraded(null);
    setAnswers({});
    try {
      const res = await axios.post('/api/study/quiz/generate', { topic: quizTopic, count: 5 });
      setQuizData(res.data.data.quiz);
      setQuizSessionId(res.data.data.sessionId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate quiz');
    }
    setLoading(false);
  };

  const handleQuizSubmit = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/quiz/submit', {
        sessionId: quizSessionId,
        answers,
      });
      setQuizGraded(res.data.data.graded);
      setQuizSubmitted(true);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to submit quiz');
    }
    setLoading(false);
  };

  const handlePlanner = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await axios.post('/api/study/planner', { examDate, subjects, hoursPerDay });
      setPlan(res.data.data.plan);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create plan');
    }
    setLoading(false);
  };

  const startFocus = async () => {
    setError('');
    const seconds = focusMinutes * 60;
    setFocusRemaining(seconds);
    try {
      const res = await axios.post('/api/study/focus/start', {
        topic: focusTopic,
        duration: seconds,
      });
      setFocusSessionId(res.data.data.session._id);
      setFocusRunning(true);
      focusInterval.current = setInterval(() => {
        setFocusRemaining((r) => {
          if (r <= 1) {
            completeFocus(seconds);
            return 0;
          }
          return r - 1;
        });
      }, 1000);
    } catch {
      setError('Failed to start focus session');
    }
  };

  const completeFocus = async (duration) => {
    clearInterval(focusInterval.current);
    setFocusRunning(false);
    if (focusSessionId) {
      try {
        await axios.put('/api/study/focus/complete', {
          sessionId: focusSessionId,
          actualDuration: duration,
        });
      } catch (e) {
        console.error(e);
      }
    }
  };

  const stopFocus = () => {
    clearInterval(focusInterval.current);
    setFocusRunning(false);
    if (focusSessionId) {
      const elapsed = focusMinutes * 60 - focusRemaining;
      completeFocus(elapsed);
    }
  };

  return (
    <EmotionalBackground>
      <div className="min-h-screen pb-20">
        <Navbar />
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
          {/* Editorial Learning Studio Header */}
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-white/[0.08]">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-widest text-sky-400">
                Study Studio • Three-Panel Learning Environment
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-0.5">
                Study Studio
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Personal Study Library on the left, Document & Quiz Workspace in the center, and Contextual AI Tutor on the right.
              </p>
            </div>
            <div className="text-[11px] font-mono text-slate-400">
              {selectedResourceIds.length > 0
                ? `${selectedResourceIds.length} document(s) scoped`
                : 'All uploaded documents active'}
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-rose-200 text-xs">
              {error}
            </div>
          )}

          {/* Three-Panel Learning Studio */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* LEFT PANEL: Personal Study Library */}
            <aside className="lg:col-span-3 flex flex-col">
              <StudyResourcePanel
                selectedIds={selectedResourceIds}
                onSelectionChange={setSelectedResourceIds}
              />
            </aside>

            {/* CENTER PANEL: Learning Workspace */}
            <section className="lg:col-span-5 flex flex-col space-y-3.5">
              {/* Frosted Glass Tab Pill Bar */}
              <div className="rounded-2xl bg-slate-950/70 backdrop-blur-xl border border-white/[0.12] p-1.5 flex flex-wrap gap-1 shadow-lg">
                {TABS.filter((t) => t.id !== 'chat-ai').map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id);
                        setError('');
                      }}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                        active
                          ? 'text-white bg-violet-600/80 shadow-[0_0_14px_rgba(124,58,237,0.45)]'
                          : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active ? 'text-white' : 'text-slate-400'}`} />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="glass-panel p-5 flex-1 flex flex-col">
                {activeTab === 'ask' && (
                  <div className="flex flex-col flex-1">
                    <h2 className="text-base font-bold text-white mb-1">Ask From Your Notes</h2>
                    <p className="text-slate-400 text-xs mb-3.5">
                      Your configured AI model answers using the documents selected in the Resource Library.
                    </p>
                    <form onSubmit={handleAskResources} className="space-y-3.5">
                      <textarea
                        value={askQuestion}
                        onChange={(e) => setAskQuestion(e.target.value)}
                        className="input-field min-h-[120px]"
                        placeholder="Ask about concepts, formulas, or sections in your uploaded notes..."
                        required
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          'Summarize key concepts',
                          'Explain formulas & derivations',
                          'List likely exam questions',
                        ].map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => setAskQuestion(chip)}
                            className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-violet-500/20 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-colors"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                      <button type="submit" disabled={loading} className="btn-primary">
                        {loading ? 'Analyzing...' : 'Ask Auralis AI'}
                      </button>
                    </form>
                    {askResult && (
                      <div className="mt-6 pt-4 border-t border-white/[0.08] space-y-2.5">
                        <p className="text-[11px] font-mono text-cyan-400">
                          Sources: {askResult.resourcesUsed?.map((r) => r.originalName).join(', ')}
                        </p>
                        <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">{askResult.answer}</p>
                      </div>
                    )}
                  </div>
          )}

          {activeTab === 'from-notes' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">Notes from Uploaded Materials</h2>
              <form onSubmit={handleFromNotes} className="space-y-4">
                <input
                  type="text"
                  value={fromNotesTopic}
                  onChange={(e) => setFromNotesTopic(e.target.value)}
                  className="input-field"
                  placeholder="Focus topic (optional)"
                />
                <button type="submit" disabled={loading} className="btn-primary">
                  {loading ? 'Generating...' : 'Generate Notes with Auralis AI'}
                </button>
              </form>
              {fromNotesResult && (
                <div className="mt-6 space-y-4">
                  <p className="text-slate-300">{fromNotesResult.summary}</p>
                  <ul className="list-disc list-inside text-slate-300 space-y-1">
                    {fromNotesResult.keyPoints?.map((p, i) => (
                      <li key={i}>{p}</li>
                    ))}
                  </ul>
                  {fromNotesResult.definitions?.length > 0 && (
                    <div>
                      <h3 className="text-cyan-300 font-medium mb-2">Definitions</h3>
                      {fromNotesResult.definitions.map((d, i) => (
                        <p key={i} className="text-sm text-slate-400">
                          <strong className="text-slate-200">{d.term}:</strong> {d.meaning}
                        </p>
                      ))}
                    </div>
                  )}
                  <p className="text-sm italic text-slate-500">{fromNotesResult.reviewTip}</p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'from-quiz' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">Quiz from Uploaded Materials</h2>
              {!fromQuizData ? (
                <form onSubmit={handleFromQuizGenerate} className="space-y-4">
                  <button type="submit" disabled={loading} className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600">
                    {loading ? 'Generating...' : 'Generate Quiz from Files'}
                  </button>
                </form>
              ) : (
                <div className="space-y-6">
                  <p className="text-sm text-slate-400">{fromQuizData.topic}</p>
                  {fromQuizData.questions?.map((q) => (
                    <div key={q.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700">
                      <p className="font-medium mb-3">{q.question}</p>
                      {q.type === 'mcq' ? (
                        <div className="space-y-2">
                          {q.options.map((opt, idx) => (
                            <label key={idx} className="flex items-center gap-2 text-sm">
                              <input
                                type="radio"
                                name={q.id}
                                disabled={fromQuizSubmitted}
                                checked={fromAnswers[q.id] === idx}
                                onChange={() => setFromAnswers({ ...fromAnswers, [q.id]: idx })}
                              />
                              <span className="text-slate-300">{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <textarea
                          className="input-field min-h-[80px]"
                          disabled={fromQuizSubmitted}
                          value={fromAnswers[q.id] || ''}
                          onChange={(e) => setFromAnswers({ ...fromAnswers, [q.id]: e.target.value })}
                        />
                      )}
                      {fromQuizSubmitted && fromQuizGraded && (
                        <p className="mt-2 text-sm text-emerald-300">
                          {fromQuizGraded.results.find((r) => r.id === q.id)?.explanation}
                        </p>
                      )}
                    </div>
                  ))}
                  {!fromQuizSubmitted ? (
                    <button type="button" onClick={handleFromQuizSubmit} disabled={loading} className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600">
                      Submit & Show Answers
                    </button>
                  ) : (
                    <p className="text-emerald-300 font-semibold">
                      Score: {fromQuizGraded.score}/{fromQuizGraded.totalMcq} ({fromQuizGraded.percentage}%)
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'revision' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">Study Revision Assistant</h2>
              <p className="text-slate-400 text-sm mb-4">
                Identifies important topics, recurring concepts, and builds a revision plan from your files.
              </p>
              <button type="button" onClick={handleRevision} disabled={loading} className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600">
                {loading ? 'Analyzing...' : 'Generate Revision Plan'}
              </button>
              {revisionResult && (
                <div className="mt-6 space-y-6">
                  <div>
                    <h3 className="text-emerald-300 font-medium mb-2">Important Topics</h3>
                    {revisionResult.importantTopics?.map((t, i) => (
                      <div key={i} className="text-sm text-slate-300 mb-2 p-2 bg-slate-900/50 rounded">
                        <span className={`text-xs px-2 py-0.5 rounded mr-2 ${
                          t.importance === 'high' ? 'bg-red-500/30' : t.importance === 'medium' ? 'bg-amber-500/30' : 'bg-slate-600'
                        }`}>{t.importance}</span>
                        {t.topic} — {t.reason}
                      </div>
                    ))}
                  </div>
                  <div>
                    <h3 className="text-cyan-300 font-medium mb-2">Frequent Concepts</h3>
                    <div className="flex flex-wrap gap-2">
                      {revisionResult.frequentConcepts?.map((c, i) => (
                        <span key={i} className="px-2 py-1 bg-cyan-500/20 text-cyan-200 rounded text-sm">{c}</span>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-cyan-300 font-medium mb-2">Revision Schedule</h3>
                    {revisionResult.revisionPlan?.map((day) => (
                      <div key={day.day} className="p-3 mb-2 border border-slate-700 rounded-lg">
                        <p className="font-medium text-slate-200">Day {day.day}: {day.label}</p>
                        <p className="text-sm text-emerald-400">{day.focus}</p>
                        <ul className="list-disc list-inside text-sm text-slate-400 mt-1">
                          {day.tasks?.map((t, j) => (
                            <li key={j}>{t}</li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                  <ul className="list-disc list-inside text-sm text-slate-500">
                    {revisionResult.examTips?.map((tip, i) => (
                      <li key={i}>{tip}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {activeTab === 'doubt' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">AI Doubt Solver</h2>
              <p className="text-slate-400 text-sm mb-4">
                Ask questions in mathematics, science, engineering, or programming.
              </p>
              <form onSubmit={handleDoubt} className="space-y-4">
                <textarea
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  className="input-field min-h-[120px]"
                  placeholder="e.g. Explain recursion in programming with an example..."
                  required
                />
                <button type="submit" disabled={loading} className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600">
                  {loading ? 'Thinking...' : 'Get Explanation'}
                </button>
              </form>
              {doubtResult && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-6 space-y-4">
                  <span className="text-xs px-2 py-1 rounded bg-emerald-500/20 text-emerald-300">
                    {doubtResult.subject}
                  </span>
                  <p className="text-slate-200 whitespace-pre-wrap">{doubtResult.explanation}</p>
                  <div>
                    <h3 className="font-medium text-emerald-300 mb-2">Steps</h3>
                    <ol className="list-decimal list-inside space-y-1 text-slate-300 text-sm">
                      {doubtResult.steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <h3 className="font-medium text-cyan-300 mb-2">Tips</h3>
                    <ul className="list-disc list-inside text-slate-400 text-sm">
                      {doubtResult.tips.map((t, i) => (
                        <li key={i}>{t}</li>
                      ))}
                    </ul>
                  </div>
                </motion.div>
              )}
            </div>
          )}

          {activeTab === 'notes' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">Notes Generator</h2>
              <form onSubmit={handleNotes} className="space-y-4">
                <input
                  type="text"
                  value={notesTopic}
                  onChange={(e) => setNotesTopic(e.target.value)}
                  className="input-field"
                  placeholder="Topic title (optional)"
                />
                <textarea
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  className="input-field min-h-[140px]"
                  placeholder="Paste lecture notes, textbook content, or describe what you studied..."
                  required
                />
                <button type="submit" disabled={loading} className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600">
                  {loading ? 'Generating...' : 'Generate Notes'}
                </button>
              </form>
              {notesResult && (
                <div className="mt-6 space-y-4">
                  <div>
                    <h3 className="font-medium text-emerald-300 mb-2">Summary</h3>
                    <p className="text-slate-300">{notesResult.summary}</p>
                  </div>
                  <div>
                    <h3 className="font-medium text-cyan-300 mb-2">Key Points</h3>
                    <ul className="list-disc list-inside text-slate-300 space-y-1">
                      {notesResult.keyPoints.map((p, i) => (
                        <li key={i}>{p}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-sm text-slate-500 italic">{notesResult.reviewTip}</p>
                </div>
              )}
            </div>
          )}

          {activeTab === 'quiz' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">Quiz Generator</h2>
              {!quizData ? (
                <form onSubmit={handleQuizGenerate} className="space-y-4">
                  <input
                    type="text"
                    value={quizTopic}
                    onChange={(e) => setQuizTopic(e.target.value)}
                    className="input-field"
                    placeholder="Topic (e.g. Binary Search Trees)"
                    required
                  />
                  <button type="submit" disabled={loading} className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600">
                    {loading ? 'Generating...' : 'Generate Quiz'}
                  </button>
                </form>
              ) : (
                <div className="space-y-6">
                  <p className="text-sm text-slate-400">
                    {quizData.subject} · {quizData.totalQuestions} questions
                  </p>
                  {quizData.questions.map((q) => (
                    <div key={q.id} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700">
                      <p className="font-medium mb-3">{q.question}</p>
                      {q.type === 'mcq' ? (
                        <div className="space-y-2">
                          {q.options.map((opt, idx) => (
                            <label key={idx} className="flex items-center gap-2 cursor-pointer text-sm">
                              <input
                                type="radio"
                                name={q.id}
                                disabled={quizSubmitted}
                                checked={answers[q.id] === idx}
                                onChange={() => setAnswers({ ...answers, [q.id]: idx })}
                              />
                              <span className="text-slate-300">{opt}</span>
                            </label>
                          ))}
                        </div>
                      ) : (
                        <textarea
                          className="input-field min-h-[80px]"
                          disabled={quizSubmitted}
                          value={answers[q.id] || ''}
                          onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
                          placeholder="Your answer..."
                        />
                      )}
                      {quizSubmitted && quizGraded && (
                        <p
                          className={`mt-3 text-sm ${
                            quizGraded.results.find((r) => r.id === q.id)?.isCorrect
                              ? 'text-emerald-400'
                              : 'text-amber-300'
                          }`}
                        >
                          {quizGraded.results.find((r) => r.id === q.id)?.explanation}
                          {q.type === 'short' && (
                            <span className="block mt-1 text-slate-400">
                              Sample: {q.sampleAnswer}
                            </span>
                          )}
                        </p>
                      )}
                    </div>
                  ))}
                  {!quizSubmitted ? (
                    <button
                      type="button"
                      onClick={handleQuizSubmit}
                      disabled={loading}
                      className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600"
                    >
                      Submit & Show Answers
                    </button>
                  ) : (
                    <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
                      <p className="text-lg font-semibold text-emerald-300">
                        Score: {quizGraded.score}/{quizGraded.totalMcq} MCQs ({quizGraded.percentage}%)
                      </p>
                      <button
                        type="button"
                        className="btn-secondary mt-4"
                        onClick={() => {
                          setQuizData(null);
                          setQuizSubmitted(false);
                          setQuizGraded(null);
                        }}
                      >
                        New Quiz
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'planner' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">Study Planner</h2>
              <form onSubmit={handlePlanner} className="space-y-4">
                <div>
                  <label className="block text-sm mb-1 text-slate-400">Exam date</label>
                  <input
                    type="date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="input-field"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm mb-1 text-slate-400">Subjects (comma-separated)</label>
                  <input
                    type="text"
                    value={subjects}
                    onChange={(e) => setSubjects(e.target.value)}
                    className="input-field"
                    placeholder="Math, Physics, Chemistry"
                    required
                  />
                </div>
                <div>
                  <label className="block text-sm mb-1 text-slate-400">Hours per day</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={hoursPerDay}
                    onChange={(e) => setHoursPerDay(Number(e.target.value))}
                    className="input-field"
                  />
                </div>
                <button type="submit" disabled={loading} className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600">
                  {loading ? 'Planning...' : 'Create Schedule'}
                </button>
              </form>
              {plan && (
                <div className="mt-6 space-y-4 max-h-[480px] overflow-y-auto">
                  <p className="text-slate-400 text-sm">
                    {plan.daysLeft} days until exam · {plan.hoursPerDay}h/day
                  </p>
                  {plan.schedule.map((day) => (
                    <div key={day.date} className="p-4 rounded-xl bg-slate-900/50 border border-slate-700">
                      <h3 className="font-medium text-emerald-300">{day.label}</h3>
                      {day.subjects.map((sub, i) => (
                        <div key={i} className="mt-2 text-sm">
                          <span className="text-cyan-300">{sub.name}</span>
                          <span className="text-slate-500"> · {sub.durationMinutes} min</span>
                          <ul className="list-disc list-inside text-slate-400 mt-1">
                            {sub.tasks.map((t, j) => (
                              <li key={j}>{t}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ))}
                  <ul className="text-sm text-slate-500 list-disc list-inside">
                    {plan.advice.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {activeTab === 'focus' && (
            <div>
              <h2 className="text-xl font-semibold mb-4">Study Focus Sessions</h2>
              <p className="text-slate-400 text-sm mb-4">
                Pomodoro-style focus for studying — saved separately from Wellness Focus Mode.
              </p>
              {!focusRunning ? (
                <div className="space-y-4">
                  <input
                    type="text"
                    value={focusTopic}
                    onChange={(e) => setFocusTopic(e.target.value)}
                    className="input-field"
                    placeholder="What are you studying?"
                  />
                  <div className="flex gap-2 flex-wrap">
                    {[15, 25, 45].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setFocusMinutes(m);
                          setFocusRemaining(m * 60);
                        }}
                        className={`px-4 py-2 rounded-lg text-sm ${
                          focusMinutes === m ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {m} min
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={startFocus}
                    className="btn-primary bg-gradient-to-r from-emerald-600 to-cyan-600 w-full"
                  >
                    Start Session
                  </button>
                </div>
              ) : (
                <div className="text-center py-8">
                  <p className="text-6xl font-mono text-emerald-400 mb-4">{formatTime(focusRemaining)}</p>
                  <p className="text-slate-400 mb-6">{focusTopic || 'Study session'}</p>
                  <button type="button" onClick={stopFocus} className="btn-secondary">
                    End Early
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'chat-ai' && (
            <div>
              <h2 className="text-base font-bold text-white mb-1">Study Chat AI</h2>
              <p className="text-slate-400 text-xs mb-4">
                Conversational academic tutor connected to your active AI provider.
              </p>
              <StudyChatInline errorSetter={setError} axios={axios} />
            </div>
          )}
              </div>
            </section>

            {/* RIGHT PANEL: Contextual AI Tutor */}
            <aside className="lg:col-span-4 glass-panel p-5 flex flex-col space-y-3">
              <div className="border-b border-white/[0.08] pb-3">
                <div className="text-[10px] font-mono uppercase tracking-wider text-indigo-400">
                  Contextual AI Tutor
                </div>
                <h2 className="text-sm font-bold text-white mt-0.5">Interactive Study Assistant</h2>
                <p className="text-[11px] text-slate-400">
                  Ask follow-ups, request step-by-step derivations, or simplify concepts.
                </p>
              </div>
              <StudyChatInline errorSetter={setError} axios={axios} />
            </aside>
          </div>
        </div>
      </div>
    </EmotionalBackground>
  );
};

export default StudyMode;
