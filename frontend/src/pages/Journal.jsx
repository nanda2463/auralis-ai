import AwarenessCheckIn from '../components/AwarenessCheckIn';
import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import axios from 'axios';
import Navbar from '../components/Navbar';
import { PageHeader, SurfaceCard, EmptyState } from '../components/ui/DesignSystem';
import {
  sendWellnessChat,
  endWellnessChatSession,
  formatAiChatError,
} from '../utils/aiChatApi';
import {
  Feather,
  Sparkles,
  Send,
  Wind,
  Check,
  Edit3,
  Trash2,
  Clock,
  RefreshCw,
  MessageCircleHeart,
  AlertCircle,
} from 'lucide-react';

const MOOD_FILTERS = ['all', 'happy', 'calm', 'stressed', 'anxious', 'sad', 'focused', 'neutral'];

const MOOD_STYLES = {
  happy: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  calm: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  stressed: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  anxious: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  sad: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  focused: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  neutral: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
};

const Journal = () => {
  const [journalText, setJournalText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [latestInsight, setLatestInsight] = useState(null);
  const [feedbackSaved, setFeedbackSaved] = useState(null);

  const [moodEntries, setMoodEntries] = useState([]);
  const [reflections, setReflections] = useState([]);
  const [search, setSearch] = useState('');
  const [moodFilter, setMoodFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const [breathingActive, setBreathingActive] = useState(false);
  const [breathPhase, setBreathPhase] = useState('Inhale');
  const [breathSec, setBreathSec] = useState(4);

  // Wellness Companion Chat -> POST /api/chat/message
  const [companionMessages, setCompanionMessages] = useState([]);
  const [companionInput, setCompanionInput] = useState('');
  const [companionLoading, setCompanionLoading] = useState(false);
  const [companionSlow, setCompanionSlow] = useState(false);
  const [companionError, setCompanionError] = useState('');
  const [companionFailed, setCompanionFailed] = useState(null);
  const [companionSaving, setCompanionSaving] = useState(false);
  const [companionSavedNotice, setCompanionSavedNotice] = useState(false);
  const companionInFlightRef = useRef(false);
  const companionAbortRef = useRef(null);

  useEffect(() => {
    return () => companionAbortRef.current?.abort();
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (moodFilter !== 'all') params.set('mood', moodFilter);
      if (search) params.set('search', search);

      const [refRes, moodRes] = await Promise.allSettled([
        axios.get(`/api/reflections?${params}`),
        axios.get(`/api/mood?${moodFilter !== 'all' ? `mood=${moodFilter}` : ''}`),
      ]);

      if (refRes.status === 'fulfilled') {
        setReflections(refRes.value.data?.data?.reflections || []);
      }
      if (moodRes.status === 'fulfilled') {
        setMoodEntries(moodRes.value.data?.data?.entries || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [moodFilter, search]);

  useEffect(() => {
    if (!breathingActive) {
      setBreathPhase('Inhale');
      setBreathSec(4);
      return;
    }
    const id = setInterval(() => {
      setBreathSec((prev) => {
        if (prev <= 1) {
          setBreathPhase((p) => (p === 'Inhale' ? 'Hold' : p === 'Hold' ? 'Exhale' : 'Inhale'));
          return 4;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [breathingActive]);

  const handleAnalyzeJournal = async (e) => {
    e.preventDefault();
    if (!journalText.trim()) return;
    setSubmitting(true);
    setFeedbackSaved(null);
    try {
      const res = await axios.post('/api/mood/detect', { text: journalText.trim() });
      if (res.data?.success && res.data?.data) {
        setLatestInsight(res.data.data);
        setJournalText('');
        fetchData();
      }
    } catch (err) {
      console.error('Journal analysis error:', err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmFeedback = async (feedback, correctedMood = null) => {
    if (!latestInsight?.entry?.id) return;
    try {
      await axios.put(`/api/mood/${latestInsight.entry.id}/feedback`, {
        feedback,
        correctedMood,
      });
      setFeedbackSaved(feedback);
      fetchData();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDeleteMoodEntry = async (id) => {
    try {
      await axios.delete(`/api/mood/${id}`);
      setMoodEntries((prev) => prev.filter((e) => e.id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  const dispatchCompanionMessage = async (textToSend, nextMessages) => {
    if (companionInFlightRef.current) return;
    companionInFlightRef.current = true;
    setCompanionLoading(true);
    setCompanionSlow(false);
    setCompanionError('');
    setCompanionFailed(null);
    setCompanionSavedNotice(false);

    const controller = new AbortController();
    companionAbortRef.current = controller;
    const slowTimer = setTimeout(() => setCompanionSlow(true), 8000);

    try {
      const historyPayload = nextMessages
        .slice(0, -1)
        .map((m) => ({ role: m.role, content: m.content }));
      const data = await sendWellnessChat({
        message: textToSend,
        history: historyPayload,
        signal: controller.signal,
      });

      if (!data?.reply) {
        throw new Error('Empty response received from Wellness Companion.');
      }

      const meta =
        import.meta.env.DEV && data.provider
          ? {
              provider: data.provider,
              model: data.model,
              executionSource: data.executionSource,
            }
          : null;

      setCompanionMessages([
        ...nextMessages,
        { role: 'assistant', content: data.reply, meta },
      ]);
    } catch (err) {
      if (err?.code !== 'ERR_CANCELED') {
        setCompanionError(
          formatAiChatError(err, 'Wellness Companion is currently unreachable.')
        );
        setCompanionFailed({ text: textToSend, nextMessages });
      }
    } finally {
      clearTimeout(slowTimer);
      companionInFlightRef.current = false;
      companionAbortRef.current = null;
      setCompanionSlow(false);
      setCompanionLoading(false);
    }
  };

  const handleSendCompanion = async (e, overrideText = null) => {
    if (e) e.preventDefault();
    const text = (overrideText ?? companionInput).trim();
    if (!text || companionLoading || companionInFlightRef.current) return;

    const nextMessages = [...companionMessages, { role: 'user', content: text }];
    setCompanionMessages(nextMessages);
    if (overrideText === null) setCompanionInput('');
    await dispatchCompanionMessage(text, nextMessages);
  };

  const handleRetryCompanion = async () => {
    if (!companionFailed || companionInFlightRef.current) return;
    await dispatchCompanionMessage(companionFailed.text, companionFailed.nextMessages);
  };

  const handleSaveCompanionReflection = async () => {
    const userMsgs = companionMessages.filter((m) => m.role === 'user');
    if (userMsgs.length === 0 || companionSaving) return;
    setCompanionSaving(true);
    setCompanionError('');
    try {
      await endWellnessChatSession({ messages: userMsgs });
      setCompanionSavedNotice(true);
      fetchData();
    } catch (err) {
      setCompanionError(formatAiChatError(err, 'Failed to save wellness reflection.'));
    } finally {
      setCompanionSaving(false);
    }
  };

  return (
    <div className="min-h-screen pb-20">
      <Navbar />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        <PageHeader
          eyebrow="Inner Space"
          title="Reflective Journal & Wellness"
          subtitle="A calm space for free-form writing, non-diagnostic AI emotional themes, and guided breathing."
        />

        <AwarenessCheckIn onSaved={fetchData} />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Cols: AI Journal Composer & Insights */}
          <div className="lg:col-span-8 space-y-6">
            <SurfaceCard className="p-6 space-y-4">
              <div className="flex items-center space-x-2 text-sm font-bold text-white">
                <Feather className="w-4 h-4 text-emerald-400" />
                <span>Free-Form Journal</span>
              </div>
              <form onSubmit={handleAnalyzeJournal} className="space-y-3">
                <textarea
                  rows={5}
                  value={journalText}
                  onChange={(e) => setJournalText(e.target.value)}
                  placeholder="Write freely about your day, thoughts, energy, or what's on your mind..."
                  className="input-field resize-none leading-relaxed"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    Text-only reflection • Never claims to diagnose mental-health conditions
                  </span>
                  <button type="submit" disabled={submitting || !journalText.trim()} className="btn-primary flex items-center space-x-2 disabled:opacity-40">
                    {submitting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>{submitting ? 'Reflecting...' : 'Reflect with AI'}</span>
                  </button>
                </div>
              </form>
            </SurfaceCard>

            <AnimatePresence>
              {latestInsight && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="glass-panel p-6 space-y-4 border-emerald-500/30"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <Sparkles className="w-4 h-4 text-emerald-400" />
                      <span className="text-sm font-bold text-white capitalize">
                        Possible Theme: {latestInsight.detection?.primaryEmotion}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-400">
                      Confidence: {latestInsight.detection?.confidenceScore}% (Inferred)
                    </span>
                  </div>

                  <p className="text-xs text-slate-200 leading-relaxed">
                    {latestInsight.detection?.emotionalPatterns}
                  </p>
                  <p className="text-xs text-emerald-200 italic">
                    "{latestInsight.detection?.supportiveRecommendations}"
                  </p>

                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-400">Does this match how you feel?</span>
                    {feedbackSaved ? (
                      <span className="text-emerald-400 font-semibold flex items-center space-x-1">
                        <Check className="w-3.5 h-3.5" />
                        <span>Recorded ({feedbackSaved})</span>
                      </span>
                    ) : (
                      <div className="flex items-center space-x-2">
                        <button type="button" onClick={() => handleConfirmFeedback('confirmed')} className="btn-secondary py-1.5 px-3">
                          Confirm
                        </button>
                        <button type="button" onClick={() => handleConfirmFeedback('corrected', 'calm')} className="btn-secondary py-1.5 px-3">
                          <Edit3 className="w-3 h-3 mr-1" /> Mark Calm
                        </button>
                        <button type="button" onClick={() => handleConfirmFeedback('rejected')} className="btn-secondary py-1.5 px-3">
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Journal & Reflection History */}
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  placeholder="Search entries..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="input-field flex-1"
                />
                <select
                  value={moodFilter}
                  onChange={(e) => setMoodFilter(e.target.value)}
                  className="input-field sm:w-44"
                >
                  {MOOD_FILTERS.map((m) => (
                    <option key={m} value={m}>
                      {m === 'all' ? 'All moods' : m}
                    </option>
                  ))}
                </select>
              </div>

              {loading ? (
                <div className="py-12 text-center text-xs text-slate-400">Loading history...</div>
              ) : moodEntries.length === 0 && reflections.length === 0 ? (
                <EmptyState
                  icon={Feather}
                  title="Your Inner Space is quiet"
                  description="Write a journal reflection above to save private insights and mood history."
                />
              ) : (
                <div className="space-y-3">
                  {moodEntries.map((entry) => (
                    <SurfaceCard key={`m-${entry.id}`} className="p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className={`badge-pill capitalize ${MOOD_STYLES[entry.mood] || MOOD_STYLES.neutral}`}>
                          {entry.mood}
                        </span>
                        <div className="flex items-center space-x-2">
                          <span className="text-[11px] font-mono text-slate-500 flex items-center space-x-1">
                            <Clock className="w-3 h-3" />
                            <span>{new Date(entry.createdAt).toLocaleDateString()}</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteMoodEntry(entry.id)}
                            className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            title="Delete entry"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      {entry.journal && <p className="text-xs text-slate-200 italic">"{entry.journal}"</p>}
                      {entry.aiAnalysis?.summary && (
                        <p className="text-[11px] text-slate-400">{entry.aiAnalysis.summary}</p>
                      )}
                    </SurfaceCard>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right 4 Cols: Wellness Companion, Guided Breathing & Calm Recommendations */}
          <div className="lg:col-span-4 space-y-6">
            <SurfaceCard className="p-5 space-y-3 border-emerald-500/20">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2 text-sm font-bold text-white">
                  <MessageCircleHeart className="w-4 h-4 text-emerald-400" />
                  <span>Wellness Companion</span>
                </div>
                {companionMessages.some((m) => m.role === 'user') && (
                  <button
                    type="button"
                    disabled={companionSaving}
                    onClick={handleSaveCompanionReflection}
                    className="text-[11px] text-emerald-300 hover:text-emerald-200 font-semibold disabled:opacity-40"
                  >
                    {companionSaving ? 'Saving...' : 'Save Session'}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                Supportive check-in respecting your Cloud privacy settings in AI Models.
              </p>

              <div className="min-h-[160px] max-h-[260px] overflow-y-auto space-y-2.5 pr-1">
                {companionMessages.length === 0 ? (
                  <div className="space-y-2 py-2">
                    <p className="text-xs text-slate-400">
                      Share how your energy or stress feels right now:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Help me reset my focus',
                        'Feeling overwhelmed today',
                      ].map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => handleSendCompanion(null, prompt)}
                          className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-emerald-500/15 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-colors"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  companionMessages.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[90%] px-3 py-2 rounded-xl text-xs leading-relaxed whitespace-pre-wrap ${
                          msg.role === 'user'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-950/65 border border-white/10 text-slate-200'
                        }`}
                      >
                        <div>{msg.content}</div>
                        {import.meta.env.DEV && msg.meta && (
                          <div className="mt-1 pt-1 border-t border-white/10 text-[10px] font-mono text-slate-400">
                            DEV: {msg.meta.provider} • {msg.meta.model || 'n/a'} ({msg.meta.executionSource})
                          </div>
                        )}
                      </div>
                    </div>
                  ))
                )}

                {companionLoading && (
                  <div className="flex items-center justify-between text-[11px] text-slate-400 px-1">
                    <span className="animate-pulse">
                      {companionSlow ? 'Waiting on AI response...' : 'Reflecting...'}
                    </span>
                    <button
                      type="button"
                      onClick={() => companionAbortRef.current?.abort()}
                      className="text-rose-300 hover:underline"
                    >
                      Stop
                    </button>
                  </div>
                )}

                {companionError && !companionLoading && (
                  <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-rose-950/50 border border-rose-500/35 text-[11px] text-rose-200">
                    <span className="flex items-center gap-1.5 min-w-0">
                      <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      <span className="truncate">{companionError}</span>
                    </span>
                    {companionFailed && (
                      <button
                        type="button"
                        onClick={handleRetryCompanion}
                        className="text-rose-100 font-semibold hover:underline shrink-0"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                )}

                {companionSavedNotice && (
                  <div className="text-[11px] text-emerald-300">
                    Session reflection saved to your Inner Space history.
                  </div>
                )}
              </div>

              <form onSubmit={(e) => handleSendCompanion(e)} className="flex gap-2 pt-2 border-t border-white/[0.08]">
                <input
                  value={companionInput}
                  onChange={(e) => setCompanionInput(e.target.value)}
                  disabled={companionLoading}
                  placeholder="Check in with companion..."
                  className="input-field flex-1 text-xs py-2"
                />
                <button
                  type="submit"
                  disabled={companionLoading || !companionInput.trim()}
                  className="btn-primary px-3 py-2 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </SurfaceCard>

            <SurfaceCard className="p-6 space-y-4 border-emerald-500/20">
              <div className="flex items-center space-x-2 text-sm font-bold text-white">
                <Wind className="w-4 h-4 text-emerald-400" />
                <span>Guided Breathing</span>
              </div>
              <p className="text-xs text-slate-400">
                4-4-4 rhythmic breathing to pause between study blocks.
              </p>

              <div className="py-6 flex flex-col items-center justify-center rounded-2xl bg-slate-950/60 border border-white/[0.06]">
                <div className="text-2xl font-bold text-emerald-300 font-mono">
                  {breathingActive ? `${breathPhase} (${breathSec}s)` : 'Ready'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setBreathingActive((v) => !v)}
                className="btn-secondary w-full"
              >
                {breathingActive ? 'Stop Breathing Guide' : 'Start 4-4-4 Breathing'}
              </button>
            </SurfaceCard>

            <SurfaceCard className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Study-Life Balance</h3>
              <ul className="space-y-2 text-xs text-slate-300">
                <li>• Take a 5-minute screen break every 45–50 minutes of deep study.</li>
                <li>• Hydrate and rest your eyes by looking 20 feet away for 20 seconds.</li>
                <li>• Confirm or correct AI mood themes so your history reflects how you actually feel.</li>
              </ul>
            </SurfaceCard>
          </div>
        </div>
      </main>
    </div>
  );
};

export default Journal;
