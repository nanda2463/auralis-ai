import { useState, useEffect } from 'react';
import axios from 'axios';
import { motion, AnimatePresence } from 'framer-motion';
import Navbar from '../components/Navbar';
import {
  Calendar,
  Plus,
  Trash2,
  CheckCircle2,
  Clock,
  BookOpen,
  AlertCircle,
  Circle,
} from 'lucide-react';

const StudyPlanner = () => {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Computer Science');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [priority, setPriority] = useState('medium');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchPlans = async () => {
    try {
      setError(null);
      const res = await axios.get('/api/study-plans');
      setPlans(res.data?.data?.plans || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load study plans.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPlans();
  }, []);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    try {
      const res = await axios.post('/api/study-plans', {
        title,
        subject,
        scheduledDate,
        durationMinutes,
        priority,
        notes,
      });
      if (res.data?.data?.plan) {
        setPlans((prev) => [...prev, res.data.data.plan]);
        setTitle('');
        setNotes('');
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create study plan.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (plan) => {
    const nextStatus = plan.status === 'completed' ? 'planned' : 'completed';
    try {
      const res = await axios.put(`/api/study-plans/${plan.id}`, { status: nextStatus });
      if (res.data?.data?.plan) {
        setPlans((prev) => prev.map((p) => (p.id === plan.id ? res.data.data.plan : p)));
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update status.');
    }
  };

  const handleDelete = async (id) => {
    try {
      await axios.delete(`/api/study-plans/${id}`);
      setPlans((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to delete study plan.');
    }
  };

  return (
    <div className="min-h-screen pb-24 text-slate-100">
      <Navbar />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 space-y-8">
        <div>
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold mb-3">
            <Calendar className="w-3.5 h-3.5 text-indigo-400" />
            <span>Auralis AI • Persistent Study Planner</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">Study Planner</h1>
          <p className="text-sm text-slate-400 mt-1">
            Organize focused study blocks, track completion, and pace workloads in harmony with your wellness check-ins.
          </p>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-500/30 text-rose-200 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Create Study Block Form */}
        <form onSubmit={handleCreate} className="glass-panel p-6 space-y-4 border-indigo-500/30">
          <h2 className="text-base font-bold text-white flex items-center space-x-2">
            <Plus className="w-4 h-4 text-indigo-400" />
            <span>Schedule New Study Block</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Topic or assignment title..."
              className="input-field lg:col-span-2"
            />
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Subject"
              className="input-field"
            />
            <input
              type="date"
              value={scheduledDate}
              onChange={(e) => setScheduledDate(e.target.value)}
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div className="flex items-center space-x-2 text-xs">
              <Clock className="w-4 h-4 text-slate-400" />
              <span className="text-slate-400">Duration (min):</span>
              <input
                type="number"
                min={5}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className="input-field w-24 py-1.5"
              />
            </div>

            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="input-field py-2 text-xs"
            >
              <option value="low">Low Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="high">High Priority</option>
            </select>

            <button type="submit" disabled={submitting} className="btn-primary text-xs py-2.5">
              {submitting ? 'Adding...' : 'Add to Study Plan'}
            </button>
          </div>
        </form>

        {/* Study Blocks List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="glass-panel p-5 h-20 animate-pulse bg-slate-900/60" />
            ))}
          </div>
        ) : plans.length === 0 ? (
          <div className="glass-panel p-12 text-center space-y-2 border-white/5">
            <BookOpen className="w-8 h-8 text-indigo-400 mx-auto" />
            <p className="text-sm font-bold text-slate-200">No study blocks scheduled yet</p>
            <p className="text-xs text-slate-400">Create your first focused study session above.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <AnimatePresence>
              {plans.map((plan) => (
                <motion.div
                  key={plan.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className={`glass-panel p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-white/10 ${
                    plan.status === 'completed' ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start space-x-3">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(plan)}
                      className="mt-0.5 text-indigo-400 hover:text-emerald-400 transition cursor-pointer"
                    >
                      {plan.status === 'completed' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <Circle className="w-5 h-5" />
                      )}
                    </button>
                    <div>
                      <h3 className={`text-sm font-bold text-white ${plan.status === 'completed' ? 'line-through' : ''}`}>
                        {plan.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400 mt-1">
                        <span className="px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-500/30 text-indigo-300">
                          {plan.subject}
                        </span>
                        <span className="font-mono">{plan.scheduledDate}</span>
                        <span className="font-mono">{plan.durationMinutes} min</span>
                        <span className="capitalize px-2 py-0.5 rounded bg-slate-900 border border-white/10">
                          {plan.priority}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(plan.id)}
                    className="p-2 text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition self-end sm:self-center cursor-pointer"
                    title="Delete study block"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </div>
  );
};

export default StudyPlanner;
