import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Navbar from '../components/Navbar';
import { useNeural } from '../context/NeuralContext';
import {
  sendGeneralChat,
  endWellnessChatSession,
  formatAiChatError,
} from '../utils/aiChatApi';
import {
  Send,
  Paperclip,
  Plus,
  Cpu,
  Copy,
  Check,
  MessageSquare,
  Sparkles,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';

/**
 * Lightweight, zero-dependency Markdown & Code Block renderer.
 */
const MessageContent = ({ content }) => {
  const [copiedIdx, setCopiedIdx] = useState(null);
  const parts = String(content || '').split(/(```[\s\S]*?```)/g);

  const handleCopy = (code, idx) => {
    navigator.clipboard.writeText(code);
    setCopiedIdx(idx);
    setTimeout(() => setCopiedIdx(null), 1500);
  };

  return (
    <div className="space-y-2.5 text-sm leading-relaxed">
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```')) {
          const lines = part.slice(3, -3).split('\n');
          const lang = lines[0]?.trim() || 'code';
          const code = (lines[0]?.match(/^[a-zA-Z0-9_-]+$/) ? lines.slice(1) : lines).join('\n');
          return (
            <div key={idx} className="rounded-lg overflow-hidden border border-white/10 bg-zinc-950 my-2">
              <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900 border-b border-white/[0.08] text-[11px] font-mono text-zinc-400">
                <span>{lang}</span>
                <button
                  type="button"
                  onClick={() => handleCopy(code, idx)}
                  className="flex items-center space-x-1 hover:text-white cursor-pointer"
                >
                  {copiedIdx === idx ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedIdx === idx ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre className="p-3 overflow-x-auto text-xs font-mono text-cyan-200">
                <code>{code}</code>
              </pre>
            </div>
          );
        }

        // Format inline bold & bullet lines cleanly
        return (
          <div key={idx} className="space-y-1 whitespace-pre-wrap">
            {part.split('\n').map((line, lIdx) => {
              const formatted = line.replace(/\*\*(.*?)\*\*/g, '$1');
              if (line.trim().startsWith('- ') || line.trim().startsWith('* ')) {
                return (
                  <div key={lIdx} className="flex items-start space-x-2 pl-1">
                    <span className="text-violet-400 mt-0.5">•</span>
                    <span>{formatted.replace(/^[-*]\s+/, '')}</span>
                  </div>
                );
              }
              return <p key={lIdx}>{formatted}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
};

const Chat = () => {
  const [conversations, setConversations] = useState(() => {
    try {
      const saved = localStorage.getItem('auralis_conversations');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [activeConvId, setActiveConvId] = useState(() => `conv_${Date.now()}`);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      content: "Hello. I'm your Auralis AI Assistant. Ask anything about your studies, code, or how you're feeling today.",
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [slowNotice, setSlowNotice] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastFailedMessages, setLastFailedMessages] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [attachedFile, setAttachedFile] = useState(null); // { name, content }
  const [availableModels, setAvailableModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [cloudStatus, setCloudStatus] = useState(null);
  const [activeProviderInfo, setActiveProviderInfo] = useState(null);
  const { readiness, aiConnected, aiChecking, aiError, refreshAiStatus } = useNeural();

  const bottomRef = useRef(null);
  const fileInputRef = useRef(null);
  const inFlightRef = useRef(false);
  const abortRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    axios
      .get('/api/ai-providers')
      .then((res) => {
        const models = res.data?.data?.models || [];
        const providers = res.data?.data?.providers || [];
        const cs = res.data?.data?.cloudStatus || null;
        const aiMode = res.data?.data?.settings?.aiMode || 'auto';
        const routing = res.data?.data?.settings?.taskRouting?.generalAssistant;
        setAvailableModels(models);
        setCloudStatus(cs);

        const activeByok =
          providers.find((p) => p.isDefault && p.status === 'connected') ||
          providers.find((p) => p.status === 'connected') ||
          providers.find((p) => p.hasApiKey && p.providerType === 'nvidia-nemotron') ||
          null;
        setActiveProviderInfo(activeByok);
        if (activeByok && readiness?.activeSource === 'none') {
          refreshAiStatus();
        }

        // Prefer real active Cloud model when Cloud is active/auto & available; never force stale Ollama tag
        if (aiMode !== 'local' && cs?.available && cs?.defaultModel) {
          setSelectedModel(cs.defaultModel);
        } else if (readiness?.activeModelId && readiness?.activeSource !== 'none') {
          setSelectedModel(readiness.activeModelId);
        } else if (routing?.modelId) {
          setSelectedModel(routing.modelId);
        } else if (models[0]?.modelId) {
          setSelectedModel(models[0].modelId);
        }
      })
      .catch(() => {});
  }, [readiness?.activeModelId, readiness?.activeSource]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const saveConversationSnapshot = (msgs) => {
    if (msgs.length <= 1) return;
    const title = msgs.find((m) => m.role === 'user')?.content?.slice(0, 38) || 'New Conversation';
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== activeConvId);
      const updated = [{ id: activeConvId, title, updatedAt: new Date().toISOString(), messages: msgs }, ...filtered].slice(0, 15);
      localStorage.setItem('auralis_conversations', JSON.stringify(updated));
      return updated;
    });
  };

  const startNewChat = () => {
    setActiveConvId(`conv_${Date.now()}`);
    setMessages([
      {
        role: 'assistant',
        content: "Started a fresh conversation. What would you like to work on?",
      },
    ]);
    setAttachedFile(null);
  };

  const handleFileAttach = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      alert('Please attach a text/code/markdown file under 2 MB.');
      return;
    }
    const text = await file.text();
    setAttachedFile({ name: file.name, content: text.slice(0, 12000) });
  };

  // Progressive reveal for smooth streaming UX
  const streamAssistantMessage = (fullText, baseMessages, meta = null) => {
    const tokens = fullText.split(/(\s+)/);
    let idx = 0;
    const placeholder = { role: 'assistant', content: '', meta };
    setMessages([...baseMessages, placeholder]);

    const timer = setInterval(() => {
      idx += 4;
      const partial = tokens.slice(0, idx).join('');
      const updated = [...baseMessages, { role: 'assistant', content: partial, meta }];
      setMessages(updated);
      if (idx >= tokens.length) {
        clearInterval(timer);
        saveConversationSnapshot(updated);
      }
    }, 18);
  };

  const dispatchChatRequest = async (conversationMessages) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setSlowNotice(false);
    setErrorMsg('');
    setLastFailedMessages(null);

    const controller = new AbortController();
    abortRef.current = controller;
    const slowTimer = setTimeout(() => setSlowNotice(true), 8000);

    try {
      const matchedModel = availableModels.find((m) => m.modelId === selectedModel);
      const data = await sendGeneralChat({
        messages: conversationMessages.map((m) => ({ role: m.role, content: m.content })),
        model: selectedModel || undefined,
        providerId: matchedModel?.providerId || undefined,
        signal: controller.signal,
      });

      if (!data?.reply) {
        throw new Error('Empty response received from Auralis AI.');
      }

      const meta =
        data.provider || data.model
          ? {
              provider: data.provider,
              model: data.model,
              executionSource: data.executionSource,
              fallbackUsed: Boolean(data.fallbackUsed),
            }
          : null;

      streamAssistantMessage(data.reply, conversationMessages, meta);
    } catch (err) {
      if (err?.code !== 'ERR_CANCELED') {
        setErrorMsg(formatAiChatError(err, 'Unable to reach Auralis AI right now.'));
        setLastFailedMessages(conversationMessages);
      }
    } finally {
      clearTimeout(slowTimer);
      inFlightRef.current = false;
      abortRef.current = null;
      setSlowNotice(false);
      setLoading(false);
    }
  };

  const sendMessage = async (e) => {
    if (e) e.preventDefault();
    if (inFlightRef.current || loading) return;
    if (!input.trim() && !attachedFile) return;

    const composedContent = attachedFile
      ? `${input.trim()}\n\n[Attached File: ${attachedFile.name}]\n\`\`\`\n${attachedFile.content}\n\`\`\``
      : input.trim();

    const userMsg = { role: 'user', content: composedContent };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setAttachedFile(null);

    await dispatchChatRequest(newMessages);
  };

  const retryLast = async () => {
    if (!lastFailedMessages || inFlightRef.current) return;
    await dispatchChatRequest(lastFailedMessages);
  };

  const endSession = async () => {
    if (inFlightRef.current || loading) return;
    setLoading(true);
    try {
      const userMessages = messages.filter((m) => m.role === 'user');
      await endWellnessChatSession({ messages: userMessages });
      navigate('/journal');
    } catch (err) {
      setErrorMsg(formatAiChatError(err, 'Failed to save reflection.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <div className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 flex gap-5 h-[calc(100vh-3.5rem)]">
        {/* Left Conversation History Sidebar */}
        {sidebarOpen && (
          <aside className="hidden md:flex w-64 shrink-0 flex-col rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3 space-y-3">
            <button
              type="button"
              onClick={startNewChat}
              className="btn-primary w-full justify-start space-x-2"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Conversation</span>
            </button>

            <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 px-1 pt-1">
              Recent Threads
            </div>

            <div className="flex-1 overflow-y-auto space-y-1">
              {conversations.length === 0 ? (
                <p className="text-xs text-zinc-500 px-2 py-4">No saved conversations yet.</p>
              ) : (
                conversations.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveConvId(c.id);
                      setMessages(c.messages);
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-lg text-xs truncate flex items-center space-x-2 transition cursor-pointer ${
                      c.id === activeConvId
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200'
                    }`}
                  >
                    <MessageSquare className="w-3.5 h-3.5 shrink-0 text-violet-400" />
                    <span className="truncate">{c.title}</span>
                  </button>
                ))
              )}
            </div>
          </aside>
        )}

        {/* Central Conversational Workspace */}
        <section className="flex-1 flex flex-col rounded-xl bg-zinc-900/75 border border-white/[0.08] overflow-hidden">
          {/* Header Bar */}
          <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="hidden md:inline-flex p-1.5 rounded-lg bg-zinc-950 border border-white/10 text-zinc-400 hover:text-white cursor-pointer"
                title="Toggle History"
              >
                {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
              </button>
              <Sparkles className="w-4 h-4 text-violet-400" />
              <h1 className="text-sm font-bold text-white">AI Assistant</h1>
            </div>

            <div className="flex items-center space-x-2.5">
              {(() => {
                const isLocalOnline =
                  readiness?.activeSource === 'local' ||
                  Boolean(activeProviderInfo && ['ollama', 'lmstudio'].includes(activeProviderInfo.providerType) && activeProviderInfo.status === 'connected');
                const isCloudOrByokOnline =
                  Boolean(cloudStatus?.available) ||
                  readiness?.activeSource === 'cloud' ||
                  readiness?.activeSource === 'provider' ||
                  Boolean(activeProviderInfo && !['ollama', 'lmstudio'].includes(activeProviderInfo.providerType)) ||
                  (aiConnected && !isLocalOnline);
                const isConnecting = aiChecking && !isCloudOrByokOnline && !isLocalOnline && !aiError;
                const badgeClass = isCloudOrByokOnline
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : isLocalOnline
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                  : isConnecting
                  ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                  : aiError
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300';
                const dotClass = isCloudOrByokOnline
                  ? 'bg-emerald-400'
                  : isLocalOnline
                  ? 'bg-cyan-400'
                  : isConnecting
                  ? 'bg-sky-400 animate-pulse'
                  : aiError
                  ? 'bg-rose-400'
                  : 'bg-amber-400';
                const label = isCloudOrByokOnline
                  ? activeProviderInfo?.name ||
                    (readiness?.activeProviderName && readiness.activeProviderName !== 'Unavailable'
                      ? `Online • ${readiness.activeProviderName}`
                      : 'Online • NVIDIA Cloud')
                  : isLocalOnline
                  ? `Online • ${activeProviderInfo?.name || readiness?.activeProviderName || 'Local Ollama'}`
                  : isConnecting
                  ? 'Connecting...'
                  : aiError
                  ? 'Config Error'
                  : 'Offline';

                const displayLabel =
                  isCloudOrByokOnline && !label.startsWith('Online') ? `Online • ${label}` : label;

                return (
                  <span
                    title={aiError || readiness?.verificationError || displayLabel}
                    className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-medium ${badgeClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                    <span>{displayLabel}</span>
                  </span>
                );
              })()}

              <div className="flex items-center space-x-1.5 bg-zinc-950 border border-white/10 rounded-lg px-2.5 py-1 text-xs">
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="bg-transparent text-xs font-mono text-zinc-200 focus:outline-none max-w-[230px]"
                >
                  {availableModels.length === 0 ? (
                    <option value={selectedModel} className="bg-zinc-900">
                      {selectedModel || readiness?.activeModelId || 'Loading active model...'}
                    </option>
                  ) : (
                    availableModels.map((m) => (
                      <option key={m.id} value={m.modelId} className="bg-zinc-900">
                        {m.isManagedCloud ? `${m.modelId} (Cloud)` : m.modelId}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <button
                type="button"
                onClick={endSession}
                disabled={loading || messages.filter((m) => m.role === 'user').length === 0}
                className="btn-secondary py-1.5 px-3 text-xs disabled:opacity-40"
              >
                Save to Journal
              </button>
            </div>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {messages.map((msg, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] sm:max-w-[75%] px-4 py-3 rounded-xl border ${
                    msg.role === 'user'
                      ? 'bg-violet-600/20 border-violet-500/40 text-white'
                      : 'bg-zinc-950/80 border-white/[0.08] text-zinc-200'
                  }`}
                >
                  <MessageContent content={msg.content} />
                  {import.meta.env.DEV && msg.meta && (
                    <div className="mt-2 pt-1.5 border-t border-white/10 text-[10px] font-mono text-zinc-400">
                      DEV: {msg.meta.provider} • {msg.meta.model || 'n/a'} ({msg.meta.executionSource})
                    </div>
                  )}
                </div>
              </motion.div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="px-4 py-3 rounded-xl bg-zinc-950/80 border border-white/[0.08] flex items-center gap-3 text-xs text-zinc-300">
                  <div className="flex space-x-1.5">
                    <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce" />
                    <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce delay-75" />
                    <span className="w-1.5 h-1.5 bg-violet-400 rounded-full animate-bounce delay-150" />
                  </div>
                  <span>
                    {slowNotice
                      ? 'Still reasoning on cloud model (up to 90s)...'
                      : 'Generating response...'}
                  </span>
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="text-[11px] text-rose-300 hover:underline ml-1"
                  >
                    Stop
                  </button>
                </div>
              </div>
            )}

            {errorMsg && !loading && (
              <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-rose-950/50 border border-rose-500/35 text-xs text-rose-200">
                <span className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{errorMsg}</span>
                </span>
                {lastFailedMessages && (
                  <button
                    type="button"
                    onClick={retryLast}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 font-semibold shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <form onSubmit={sendMessage} className="p-4 border-t border-white/[0.08] bg-zinc-950/60 space-y-2">
            {attachedFile && (
              <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-md bg-violet-500/15 border border-violet-500/30 text-xs text-violet-200">
                <Paperclip className="w-3 h-3" />
                <span className="font-mono">{attachedFile.name}</span>
                <button type="button" onClick={() => setAttachedFile(null)} className="hover:text-white">
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            <div className="flex items-end gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.json,.csv,.js,.ts,.py,.jsx,.tsx"
                onChange={handleFileAttach}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2.5 rounded-lg bg-zinc-900 border border-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
                title="Attach text or code file"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Ask anything... (Enter to send, Shift+Enter for newline)"
                className="input-field resize-none py-2.5 flex-1"
              />

              <button
                type="submit"
                disabled={loading || (!input.trim() && !attachedFile)}
                className="btn-primary py-2.5 px-4 disabled:opacity-40"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
};

export default Chat;
