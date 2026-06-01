import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import axios from 'axios';
import Navbar from '../components/Navbar';

const MOOD_FILTERS = ['all', 'happy', 'calm', 'stressed', 'anxious', 'sad', 'focused', 'neutral'];

const MOOD_STYLES = {
  happy: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  calm: 'bg-teal-500/20 text-teal-300 border-teal-500/30',
  stressed: 'bg-red-500/20 text-red-300 border-red-500/30',
  anxious: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  sad: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  focused: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/30',
  neutral: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
};

const Journal = () => {
  const [reflections, setReflections] = useState([]);
  const [search, setSearch] = useState('');
  const [moodFilter, setMoodFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchReflections();
  }, [moodFilter, search]);

  const fetchReflections = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (moodFilter !== 'all') params.set('mood', moodFilter);
      if (search) params.set('search', search);
      const res = await axios.get(`/api/reflections?${params}`);
      setReflections(res.data.data.reflections);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="max-w-3xl mx-auto px-4 py-8">
        <motion.h1
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl font-bold mb-2"
        >
          Reflection Journal
        </motion.h1>
        <p className="text-slate-400 mb-8">AI-generated insights from your wellness sessions</p>

        <div className="flex flex-col sm:flex-row gap-4 mb-8">
          <input
            type="text"
            placeholder="Search reflections..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field flex-1"
          />
          <select
            value={moodFilter}
            onChange={(e) => setMoodFilter(e.target.value)}
            className="input-field sm:w-40"
          >
            {MOOD_FILTERS.map((m) => (
              <option key={m} value={m}>
                {m === 'all' ? 'All moods' : m}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-purple-500" />
          </div>
        ) : reflections.length === 0 ? (
          <div className="card text-center py-16 text-slate-400">
            <div className="text-5xl mb-4">📔</div>
            <p>No reflections yet. Complete a chat session to generate your first entry.</p>
          </div>
        ) : (
          <div className="relative">
            <div className="absolute left-6 top-0 bottom-0 w-px bg-purple-500/30" />
            <div className="space-y-8">
              {reflections.map((r, i) => (
                <motion.div
                  key={r._id}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.05 }}
                  className="relative pl-16"
                >
                  <div className="absolute left-4 w-4 h-4 rounded-full bg-purple-500 border-4 border-slate-900" />
                  <div className="card">
                    <div className="flex items-center justify-between mb-3">
                      <span
                        className={`px-3 py-1 rounded-full text-xs font-semibold border capitalize ${
                          MOOD_STYLES[r.mood] || MOOD_STYLES.neutral
                        }`}
                      >
                        {r.mood}
                      </span>
                      <span className="text-xs text-slate-500">
                        {new Date(r.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-slate-200 mb-3">{r.summary}</p>
                    {r.emotionalState && (
                      <p className="text-sm text-slate-400 mb-2">
                        <span className="text-purple-400">State:</span> {r.emotionalState}
                      </p>
                    )}
                    <div className="text-sm text-slate-400 mb-2">
                      Stress level:{' '}
                      <span className="text-orange-400">{r.stressLevel}/10</span>
                    </div>
                    {r.positiveObservations?.length > 0 && (
                      <div className="mb-3">
                        <p className="text-xs text-green-400 uppercase mb-1">Positives</p>
                        <ul className="text-sm text-slate-300 space-y-1">
                          {r.positiveObservations.map((p, j) => (
                            <li key={j}>✦ {p}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {r.recommendations?.length > 0 && (
                      <div>
                        <p className="text-xs text-purple-400 uppercase mb-1">Recommendations</p>
                        <ul className="text-sm text-slate-300 space-y-1">
                          {r.recommendations.map((rec, j) => (
                            <li key={j}>→ {rec}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default Journal;
