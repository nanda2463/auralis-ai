import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Navbar from '../components/Navbar';
import { useEmotion } from '../context/EmotionContext';

const Chat = () => {
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: "Hello! I'm your wellness companion. How are you feeling today?",
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionActive, setSessionActive] = useState(true);
  const bottomRef = useRef(null);
  const { setMood } = useEmotion();
  const navigate = useNavigate();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = async (e) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userMsg = { role: 'user', content: input.trim() };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setLoading(true);

    try {
      const res = await axios.post('/api/chat/message', {
        message: userMsg.content,
        history: messages.filter((m) => m.role === 'user'),
      });
      const { reply, detectedMood } = res.data.data;
      setMood(detectedMood === 'neutral' ? 'calm' : detectedMood);
      setMessages([...newMessages, { role: 'assistant', content: reply }]);
    } catch {
      setMessages([
        ...newMessages,
        { role: 'assistant', content: "I'm here for you. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const endSession = async () => {
    setLoading(true);
    try {
      const userMessages = messages.filter((m) => m.role === 'user');
      await axios.post('/api/chat/end-session', { messages: userMessages });
      setSessionActive(false);
      navigate('/journal');
    } catch {
      alert('Failed to save reflection');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <div className="flex-1 max-w-3xl mx-auto w-full px-4 py-6 flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-2xl font-bold">Wellness Chat</h1>
          {sessionActive && (
            <button
              onClick={endSession}
              disabled={loading || messages.filter((m) => m.role === 'user').length === 0}
              className="btn-secondary text-sm"
            >
              End & Save Reflection
            </button>
          )}
        </div>

        <div className="flex-1 card overflow-y-auto mb-4 min-h-[400px] max-h-[60vh] space-y-4 p-4">
          {messages.map((msg, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[80%] px-4 py-3 rounded-2xl ${
                  msg.role === 'user'
                    ? 'bg-purple-600 text-white'
                    : 'bg-slate-700/50 text-slate-200'
                }`}
              >
                {msg.content}
              </div>
            </motion.div>
          ))}
          {loading && (
            <div className="text-slate-400 text-sm animate-pulse">Thinking...</div>
          )}
          <div ref={bottomRef} />
        </div>

        {sessionActive && (
          <form onSubmit={sendMessage} className="flex gap-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Share how you're feeling..."
              className="input-field flex-1"
            />
            <button type="submit" disabled={loading} className="btn-primary">
              Send
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default Chat;
