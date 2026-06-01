import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import axios from 'axios';
import { Link } from 'react-router-dom';

const RecommendationCard = () => {
  const [rec, setRec] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios
      .get('/api/ai/recommend-sound')
      .then((res) => setRec(res.data.data.recommendation))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="card animate-pulse h-32" />
    );
  }

  if (!rec) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="card border-purple-500/30 bg-gradient-to-br from-purple-900/30 to-slate-800/50"
    >
      <div className="flex items-start gap-4">
        <motion.div
          animate={{ scale: [1, 1.1, 1] }}
          transition={{ duration: 2, repeat: Infinity }}
          className="text-4xl"
        >
          {rec.icon}
        </motion.div>
        <div className="flex-1">
          <p className="text-xs text-purple-300 uppercase tracking-wider mb-1">
            AI Sound Recommendation
          </p>
          <h3 className="text-lg font-bold">{rec.title}</h3>
          <p className="text-sm text-slate-400 mt-1">{rec.reason}</p>
          <Link
            to="/focus"
            className="inline-block mt-3 text-sm text-purple-400 hover:text-purple-300"
          >
            Start listening →
          </Link>
        </div>
      </div>
    </motion.div>
  );
};

export default RecommendationCard;
