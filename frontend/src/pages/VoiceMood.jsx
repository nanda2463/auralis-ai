import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import axios from 'axios';
import Navbar from '../components/Navbar';
import Waveform from '../components/Waveform';
import { useEmotion } from '../context/EmotionContext';

const EMOTION_LABELS = {
  stress: { label: 'Stress', color: '#f87171', emoji: '😰' },
  sadness: { label: 'Sadness', color: '#60a5fa', emoji: '😢' },
  calmness: { label: 'Calmness', color: '#2dd4bf', emoji: '😌' },
  energy: { label: 'Energy', color: '#fbbf24', emoji: '⚡' },
};

const VoiceMood = () => {
  const [recording, setRecording] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const { setMood } = useEmotion();

  useEffect(() => {
    fetchHistory();
  }, []);

  const fetchHistory = async () => {
    try {
      const res = await axios.get('/api/voice/history');
      setHistory(res.data.data.analyses.slice(0, 5));
    } catch (e) {
      console.error(e);
    }
  };

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        await uploadAudio(blob);
      };

      mediaRecorder.start();
      setRecording(true);
      setResult(null);
    } catch {
      alert('Microphone access required for voice mood detection');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current?.state === 'recording') {
      mediaRecorderRef.current.stop();
      setRecording(false);
    }
  };

  const uploadAudio = async (blob) => {
    setAnalyzing(true);
    const formData = new FormData();
    formData.append('audio', blob, 'recording.webm');

    try {
      const res = await axios.post('/api/voice/analyze', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const { emotion, confidence, scores } = res.data.data;
      setResult({ emotion, confidence, scores });
      const moodMap = {
        stress: 'stressed',
        sadness: 'sad',
        calmness: 'calm',
        energy: 'happy',
      };
      setMood(moodMap[emotion] || 'calm');
      fetchHistory();
    } catch {
      alert('Voice analysis failed');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="min-h-screen">
      <Navbar />
      <div className="max-w-2xl mx-auto px-4 py-8">
        <motion.h1
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-4xl font-bold mb-2"
        >
          Voice Mood Detection
        </motion.h1>
        <p className="text-slate-400 mb-8">
          Speak naturally — we'll analyze emotional patterns in your voice
        </p>

        <motion.div className="card text-center mb-8">
          <Waveform isActive={recording || analyzing} color="#a78bfa" />

          <div className="mt-6">
            {!recording ? (
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                onClick={startRecording}
                disabled={analyzing}
                className="w-24 h-24 rounded-full bg-gradient-to-br from-purple-600 to-pink-600 flex items-center justify-center text-4xl mx-auto shadow-lg shadow-purple-500/30"
              >
                🎤
              </motion.button>
            ) : (
              <motion.button
                animate={{ scale: [1, 1.1, 1] }}
                transition={{ repeat: Infinity, duration: 1 }}
                onClick={stopRecording}
                className="w-24 h-24 rounded-full bg-red-600 flex items-center justify-center text-4xl mx-auto"
              >
                ⏹
              </motion.button>
            )}
          </div>

          <p className="mt-4 text-slate-400">
            {recording
              ? 'Recording... tap to stop'
              : analyzing
              ? 'Analyzing your voice...'
              : 'Tap microphone to record'}
          </p>
        </motion.div>

        {result && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="card mb-8"
          >
            <h3 className="font-bold mb-4">Analysis Results</h3>
            <div className="text-center mb-6">
              <div className="text-5xl mb-2">
                {EMOTION_LABELS[result.emotion]?.emoji || '🎭'}
              </div>
              <div className="text-xl font-bold capitalize">
                {EMOTION_LABELS[result.emotion]?.label || result.emotion}
              </div>
              <div className="text-sm text-slate-400">
                Confidence: {Math.round(result.confidence * 100)}%
              </div>
            </div>
            <div className="space-y-3">
              {Object.entries(result.scores || {}).map(([key, val]) => (
                <div key={key}>
                  <div className="flex justify-between text-sm mb-1 capitalize">
                    <span>{key}</span>
                    <span>{Math.round(val * 100)}%</span>
                  </div>
                  <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${val * 100}%` }}
                      className="h-full rounded-full"
                      style={{
                        backgroundColor: EMOTION_LABELS[key]?.color || '#8b5cf6',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}

        {history.length > 0 && (
          <div className="card">
            <h3 className="font-bold mb-4">Recent Analyses</h3>
            {history.map((h) => (
              <div
                key={h._id}
                className="flex justify-between py-2 border-b border-slate-700/50 text-sm"
              >
                <span className="capitalize">{h.emotion}</span>
                <span className="text-slate-500">
                  {new Date(h.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default VoiceMood;
