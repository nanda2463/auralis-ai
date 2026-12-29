import { Thinking } from '../components/ui/MotionDetails';
import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Send, RefreshCw, AlertCircle } from 'lucide-react';
import {
  sendStudyChat,
  fetchStudyChatHistory,
  formatAiChatError,
} from '../utils/aiChatApi';

const STARTER_PROMPTS = [
  'Explain step-by-step',
  'Give 3 key takeaways',
  'Quiz me on this topic',
];

const WELCOME_MSG = {
  role: 'assistant',
  content: 'Hi! I’m your Study Chat AI. Ask me anything about your syllabus, concepts, or problems.',
};

// Inline Study Chat UI used inside StudyMode -> connected to POST /api/study-chat/message
const StudyChatInline = ({ errorSetter, axios }) => {
  const [messages, setMessages] = useState([WELCOME_MSG]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [sessionId, setSessionId] = useState(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [localError, setLocalError] = useState('');
  const [failedPrompt, setFailedPrompt] = useState(null);

  const bottomRef = useRef(null);
  const inFlightRef = useRef(false);
  const abortRef = useRef(null);

  useEffect(() => {
    let active = true;
    fetchStudyChatHistory({ client: axios })
      .then((hist) => {
        if (!active) return;
        if (Array.isArray(hist) && hist.length > 0) {
          setMessages([WELCOME_MSG, ...hist]);
        }
      })
      .catch(() => {
        // Non-blocking: start cleanly with welcome state
      })
      .finally(() => {
        if (active) setHistoryLoading(false);
      });

    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, [axios]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const dispatchPrompt = async (textToSend, baseMessages) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setSlowNotice(false);
    setLocalError('');
    setFailedPrompt(null);
    errorSetter?.('');

    const controller = new AbortController();
    abortRef.current = controller;
    const slowTimer = setTimeout(() => setSlowNotice(true), 8000);

    try {
      const historyPayload = baseMessages
        .slice(0, -1)
        .filter((m) => m !== WELCOME_MSG)
        .map((m) => ({ role: m.role, content: m.content }));

      const data = await sendStudyChat({
        message: textToSend,
        history: historyPayload,
        sessionId,
        signal: controller.signal,
        client: axios,
      });

      if (data.sessionId) setSessionId(data.sessionId);
      if (!data.reply) {
        throw new Error('Empty response received from Study Chat AI.');
      }

      const meta =
        import.meta.env.DEV && (data.provider || data.model)
          ? {
              provider: data.provider,
              model: data.model,
              executionSource: data.executionSource,
            }
          : null;

      setMessages([
        ...baseMessages,
        {
          role: 'assistant',
          content: data.reply,
          meta,
        },
      ]);
    } catch (err) {
      if (err?.code !== 'ERR_CANCELED') {
        const msg = formatAiChatError(err, 'Failed to get Study AI response.');
        setLocalError(msg);
        errorSetter?.(msg);
        setFailedPrompt({ text: textToSend, baseMessages });
      }
    } finally {
      clearTimeout(slowTimer);
      inFlightRef.current = false;
      abortRef.current = null;
      setSlowNotice(false);
      setLoading(false);
    }
  };

  const sendPrompt = async (textToSend) => {
    const text = textToSend.trim();
    if (!text || loading || inFlightRef.current) return;

    const userMsg = { role: 'user', content: text };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    await dispatchPrompt(text, nextMessages);
  };

  const handleRetry = async () => {
    if (!failedPrompt || inFlightRef.current) return;
    await dispatchPrompt(failedPrompt.text, failedPrompt.baseMessages);
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    await sendPrompt(input);
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex-1 overflow-y-auto mb-3 min-h-[280px] max-h-[420px] space-y-3 pr-1">
        {historyLoading && (
          <div className="text-[11px] text-slate-400 px-1">Loading saved study conversation...</div>
        )}

        {messages.map((msg, i) => (
          <motion.div
            key={msg.id || i}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[92%] px-3.5 py-2.5 rounded-2xl text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                msg.role === 'user'
                  ? 'bg-violet-600 text-white shadow-md'
                  : 'bg-white/[0.06] border border-white/[0.08] text-slate-200'
              }`}
            >
              <div>{msg.content}</div>
              {import.meta.env.DEV && msg.meta && (
                <div className="mt-1.5 pt-1 border-t border-white/10 text-[10px] font-mono text-slate-400">
                  DEV: {msg.meta.provider} • {msg.meta.model || 'n/a'} ({msg.meta.executionSource})
                </div>
              )}
            </div>
          </motion.div>
        ))}

        {!historyLoading && messages.length === 1 && !loading && (
          <div className="flex flex-wrap gap-1.5 pt-2">
            {STARTER_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => sendPrompt(prompt)}
                className="px-2.5 py-1 rounded-full bg-white/[0.05] hover:bg-violet-500/20 border border-white/10 text-[11px] text-slate-300 hover:text-white transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        {loading && (
          <div className="flex items-center justify-between gap-2 text-slate-400 text-xs px-1">
            <Thinking>
              {slowNotice ? 'Reasoning with cloud tutor (up to 90s)...' : 'Thinking...'}
            </Thinking>
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="text-[11px] text-rose-300 hover:underline"
            >
              Stop
            </button>
          </div>
        )}

        {localError && !loading && (
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/35 text-[11px] text-rose-200">
            <span className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
              <span className="truncate">{localError}</span>
            </span>
            {failedPrompt && (
              <button
                type="button"
                onClick={handleRetry}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 font-semibold shrink-0"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <form onSubmit={sendMessage} className="flex gap-2 pt-2 border-t border-white/[0.08]">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={loading}
          placeholder="Ask a study question..."
          className="input-field flex-1 text-xs py-2"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="btn-primary px-3.5 py-2 flex items-center gap-1.5 disabled:opacity-40"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Send</span>
        </button>
      </form>
    </div>
  );
};

export default StudyChatInline;
