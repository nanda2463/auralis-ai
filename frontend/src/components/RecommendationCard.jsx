import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { Sparkles, Headphones, ArrowRight, Volume2 } from 'lucide-react';

const RecommendationCard = () => {
  const [rec, setRec] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios
      .get('/api/ai/recommend-sound')
      .then((res) => setRec(res.data?.data?.recommendation))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="card h-28 animate-pulse bg-slate-900/40 border border-white/5 rounded-2xl mb-8" />
    );
  }

  if (!rec) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative overflow-hidden rounded-2xl border border-purple-500/30 bg-gradient-to-r from-purple-950/40 via-slate-900/80 to-indigo-950/40 backdrop-blur-xl p-5 mb-8 shadow-xl shadow-purple-950/20 group hover:border-purple-500/50 transition-all duration-300"
    >
      <div className="absolute -top-12 -right-12 w-36 h-36 bg-purple-500/10 rounded-full blur-2xl pointer-events-none" />

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start sm:items-center space-x-4">
          <div className="w-12 h-12 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center shrink-0 text-purple-300 group-hover:scale-105 transition-transform">
            <Volume2 className="w-6 h-6 text-purple-400" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-purple-400 flex items-center space-x-1">
                <Sparkles className="w-3 h-3 text-purple-400 inline" />
                <span>NVIDIA Nemotron Sound Recommendation</span>
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30 font-medium">
                {rec.soundType || 'Binaural'}
              </span>
            </div>
            <h3 className="text-base font-bold text-white mt-0.5">{rec.title}</h3>
            <p className="text-xs text-slate-300 mt-0.5 max-w-xl">{rec.reason}</p>
          </div>
        </div>

        <Link
          to="/focus"
          className="inline-flex items-center space-x-2 px-4 py-2 rounded-xl bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 border border-purple-500/40 text-xs font-semibold transition group-hover:shadow-lg group-hover:shadow-purple-950/40 whitespace-nowrap"
        >
          <Headphones className="w-3.5 h-3.5 text-purple-300" />
          <span>Launch Audio Session</span>
          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
    </motion.div>
  );
};

export default RecommendationCard;
