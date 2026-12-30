import { useDeviceChat } from '../utils/useDeviceChat';
import StudySources from '../components/StudySources';
import { tutorPrompt } from '../utils/studyGuide';
import { localModels } from '../utils/localModels';
import { prepareDeviceInput } from '../utils/deviceChat';
import { Thinking } from '../components/ui/MotionDetails';
import { useAuth } from '../context/AuthContext';
import { accountKey, readHistory } from '../utils/accountStorage';
import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import Navbar from '../components/Navbar';
import { useNeural } from '../context/NeuralContext';
import {
  sendTutor,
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
  const { user } = useAuth();
  if (!user) return null;
  const historyKey = accountKey(user, 'conversations');
  return <ChatMode key={historyKey} historyKey={historyKey} />;
};

function ChatMode({ historyKey }) {
  const key = historyKey + ':mode';
  const [mode, setMode] = useState(() => {
    try {
      const saved = localStorage.getItem(key);
      return ['device', 'provider', 'tutor'].includes(saved) ? saved : 'tutor';
    } catch { return 'tutor'; }
  });
  function switchMode(next) {
    try { localStorage.setItem(key, next); } catch { /* Session only. */ }
    setMode(next);
  }
  const scopedKey = mode === 'provider' ? historyKey : historyKey + ':' + mode;
  return <AccountChat key={scopedKey} historyKey={scopedKey} mode={mode} switchMode={switchMode} />;
};

const AccountChat = ({ historyKey, mode, switchMode }) => {
  const local = mode === 'device';
  const cloud = mode === 'tutor';
  const [search, setSearch] = useState(false);
  const device = useDeviceChat(local);
  const blocked = local && device.status !== 'ready';
  const [providerError, setProviderError] = useState(false);
  const [conversations, setConversations] = useState(() => readHistory(localStorage, historyKey));
  const revealTimer = useRef(null);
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
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [attachedFile, setAttachedFile] = useState(null); // { name, content }
  const [availableModels, setAvailableModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState('');
  const [providers, setProviders] = useState([]);
  const [providerRefresh, setProviderRefresh] = useState(0);
  const [savingSelection, setSavingSelection] = useState(false);
  const { readiness, aiChecking, aiError, refreshAiStatus } = useNeural();
  const selectedModelInfo = availableModels.find((model) => String(model.id) === selectedModel);
  const activeProviderInfo = providers.find((provider) => provider.id === selectedModelInfo?.providerId);

  const bottomRef = useRef(null);
  const composerRef = useRef(null);
  const fileInputRef = useRef(null);
  const inFlightRef = useRef(false);
  const abortRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      clearInterval(revealTimer.current);
    };
  }, []);

  useEffect(() => {
    if (local || cloud) return;
    axios
      .get('/api/ai-providers')
      .then((res) => {
        const data = res.data?.data || {};
        const models = data.models || [];
        setProviderError(false);
        setAvailableModels(models);
        setProviders(data.providers || []);
        const selected = models.find((model) =>
          model.providerId === data.selection?.providerId && model.modelId === data.selection?.modelId
        );
        setSelectedModel(selected ? String(selected.id) : '');
      })
      .catch(() => setProviderError(true));
  }, [providerRefresh, local, cloud]);

  const changeSelection = async (value) => {
    const model = availableModels.find((item) => String(item.id) === value);
    if (!model) return;
    setSavingSelection(true);
    setErrorMsg('');
    try {
      await axios.put('/api/ai-providers/routing', {
        taskRouting: { generalAssistant: { providerId: model.providerId, modelId: model.modelId } },
      });
      setSelectedModel(value);
      refreshAiStatus();
    } catch (error) {
      setErrorMsg(error.response?.data?.message || 'Unable to save your selected provider.');
    } finally {
      setSavingSelection(false);
    }
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!conversations.length) return;
    try {
      localStorage.setItem(historyKey, JSON.stringify(conversations));
    } catch {
      setErrorMsg('This browser could not save your chat history. Check available storage.');
    }
  }, [conversations, historyKey]);

  const saveConversationSnapshot = (msgs) => {
    if (msgs.length <= 1) return;
    const title = msgs.find((m) => m.role === 'user')?.content?.slice(0, 38) || 'New Conversation';
    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== activeConvId);
      const updated = [{ id: activeConvId, title, updatedAt: new Date().toISOString(), messages: msgs }, ...filtered].slice(0, 15);
      return updated;
    });
  };

  const startNewChat = () => {
    clearInterval(revealTimer.current);
    setLastFailedMessages(null);
    setErrorMsg('');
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
    setAttachedFile({ name: file.name, content: text });
    e.target.value = '';
  };

  // Progressive reveal for smooth streaming UX
  const streamAssistantMessage = (fullText, baseMessages, meta = null) => {
    const tokens = fullText.split(/(\s+)/);
    let idx = 0;
    const placeholder = { role: 'assistant', content: '', meta };
    setMessages([...baseMessages, placeholder]);

    clearInterval(revealTimer.current);
    const timer = revealTimer.current = setInterval(() => {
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
      const data = cloud ? await sendTutor(conversationMessages, controller.signal) : local ? await device.ask(conversationMessages, controller.signal) : await sendGeneralChat({
        systemPrompt: tutorPrompt(conversationMessages),
        messages: conversationMessages.map((m) => ({ role: m.role, content: m.content })),
        model: selectedModelInfo?.modelId,
        providerId: selectedModelInfo?.providerId,
        signal: controller.signal,
      });

      if (!data?.reply) {
        throw Object.assign(new Error('Empty reply'), { code: 'EMPTY_REPLY' });
      }

      const reply = data.reply;
      const meta =
        data.provider || data.model
          ? {
              provider: data.provider,
              ...(cloud && { sources: data.sources, checked: data.checked, searchFailed: data.searchFailed }),
              model: data.model,
              executionSource: data.executionSource,
              fallbackUsed: Boolean(data.fallbackUsed),
            }
          : null;

      if (local || cloud) {
        const updated = [...conversationMessages, { role: 'assistant', content: reply, meta }];
        setMessages(updated);
        saveConversationSnapshot(updated);
      } else streamAssistantMessage(reply, conversationMessages, meta);
    } catch (err) {
      if (local && err?.code === 'ERR_CANCELED') {
        setErrorMsg('Stopped. Load the model again to retry.');
        setLastFailedMessages(conversationMessages);
      } else if (err?.code !== 'ERR_CANCELED') {
        setErrorMsg(local ? 'The on-device model stopped. Reload it or try a shorter question.'
          : err.code === 'EMPTY_REPLY' ? 'Your provider returned an empty answer. Retry or select another model.'
          : formatAiChatError(err, 'Unable to reach Auralis AI right now.'));
        setLastFailedMessages(conversationMessages);
      }
    } finally {
      if (!local && !cloud) {
        setProviderRefresh((value) => value + 1);
        refreshAiStatus();
      }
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
    if (blocked || (!input.trim() && !attachedFile)) return;

    const composedContent = local ? prepareDeviceInput(input, attachedFile) : { content: attachedFile
      ? `${input.trim()}\n\n[Attached File: ${attachedFile.name}]\n\`\`\`\n${attachedFile.content.slice(0, 12000)}\n\`\`\``
      : input.trim() };
    if (cloud && search) composedContent.query = input.trim().slice(0,120);
    setSearch(false);
    const userMsg = { role: 'user', ...composedContent };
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
    <div className="assistant-room flex flex-col">
      <Navbar />

      <div className="relative min-h-0 flex-1 max-w-7xl mx-auto w-full px-2 sm:px-5 py-3 flex gap-4">
        {/* Left Conversation History Sidebar */}
        {sidebarOpen && (
          <aside className="thread-list flex w-64 shrink-0 flex-col rounded-xl bg-zinc-900/75 border border-white/[0.08] p-3 space-y-3">
            <button
              type="button"
              disabled={loading}
              onClick={() => { startNewChat(); if (window.innerWidth < 768) setSidebarOpen(false); }}
              className="btn-primary w-full justify-start space-x-2"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Conversation</span>
            </button>

            <button className="md:hidden btn-secondary w-full" type="button" onClick={() => setSidebarOpen(false)}>Back to chat</button>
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
                    disabled={loading}
                    onClick={() => {
                      clearInterval(revealTimer.current);
                      setLastFailedMessages(null);
                      setErrorMsg('');
                      setActiveConvId(c.id);
                      setMessages(c.messages);
                      if (window.innerWidth < 768) setSidebarOpen(false);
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
        <section className="thread-room min-w-0 flex-1 flex flex-col rounded-xl bg-zinc-900/75 border border-white/[0.08] overflow-hidden">
          {/* Header Bar */}
          <div className="px-4 py-3 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center space-x-2.5">
              <button
                type="button"
                onClick={() => setSidebarOpen((v) => !v)}
                className="inline-flex p-1.5 rounded-lg bg-zinc-950 border border-white/10 text-zinc-400 hover:text-white cursor-pointer"
                title="Toggle History" aria-expanded={sidebarOpen}
              >
                {sidebarOpen ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeftOpen className="w-4 h-4" />}
              </button>
              <Sparkles className="w-4 h-4 text-violet-400" />
              <h1 className="text-sm font-bold text-white">AI Assistant</h1>
            </div>

            <select className="device-switch" aria-label="Assistant mode" value={mode} disabled={loading || savingSelection}
              onChange={event => {
                if ((input.trim() || attachedFile) && !window.confirm('Discard this draft and switch to a separate chat history?')) return;
                switchMode(event.target.value);
              }}>
              <option value="tutor">Free cloud tutor</option>
              <option value="device">On this device</option>
              <option value="provider">My provider</option>
            </select>
            {!local && !cloud && <div className="thread-actions flex items-center gap-2">
              {(() => {
                const isVerified = Boolean(
                  activeProviderInfo?.status === 'connected' &&
                  activeProviderInfo.verifiedModelId === selectedModelInfo?.modelId &&
                  readiness?.activeSource !== 'none'
                );
                const isLocalOnline = isVerified && readiness?.activeSource === 'local';
                const isCloudOrByokOnline = isVerified && !isLocalOnline;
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
                      : 'Online')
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
                  aria-label="AI model" value={selectedModel}
                  onChange={(e) => changeSelection(e.target.value)}
                  disabled={savingSelection || loading}
                  className="bg-transparent text-xs font-mono text-zinc-200 focus:outline-none max-w-[230px]"
                >
                  {!selectedModel && (
                    <option value="" disabled className="bg-zinc-900">
                      {readiness?.activeModelId || 'Select a provider model'}
                    </option>
                  )}
                  {availableModels.map((model) => {
                    const owner = providers.find((provider) => provider.id === model.providerId);
                    return (
                      <option key={model.id} value={model.id} className="bg-zinc-900">
                        {model.modelId}{owner ? ` · ${owner.name}` : ''}
                      </option>
                    );
                  })}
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
            </div>}
          </div>
          {cloud ? <div className="device-info"><p>Llama 3.3 70B · Recent messages and attached text go to Cloudflare. Up to 10 requests daily, subject to shared availability.</p></div> : local ? (
            <div className="device-info">
              <div role="status">
                <label>On this device{' '}
                  <select aria-label="On-device model" className="rounded-lg p-1 bg-inherit font-semibold"
                    value={device.model} disabled={loading || device.status === 'loading'}
                    onChange={event => device.selectModel(event.target.value)}>
                    <option value="tutor">Tutor · Qwen3</option>
                    <option value="compact">Compact · SmolLM2</option>
                  </select>
                </label>
                {device.status === 'ready' ? <p>Ready · {device.saved?.complete
                  ? device.restored ? 'Opened from this browser’s saved files.' : 'Saved in this browser for next time.'
                  : 'Running in memory. This browser may need to download files again.'}</p>
                  : device.status === 'loading' ? <p>{device.progress}</p> : <>
                    <p>{!device.saved ? 'Checking saved files…' : device.saved.complete ? 'Model saved in this browser.'
                      : device.saved.weights ? 'Model saved. Some supporting files may need downloading.'
                      : 'About ' + localModels[device.model].size + ' on first load from Hugging Face or Auralis.'} {device.saved?.unavailable && 'Browser storage unavailable. Files may need downloading again.'} Chats stay in this browser.</p>
                    {device.status === 'failed' && <p role="alert">{device.message}</p>}
                  </>}
              </div>
              {device.status === 'failed' && ['storage', 'model', 'testing', 'network'].includes(device.failure) &&
                <button type="button" className="underline" onClick={() => device.load(true)}>Retry without caching</button>}
              {device.status !== 'ready' && <button type="button" className="btn-secondary" disabled={!device.saved && device.status === 'idle'}
                onClick={() => device.status === 'loading' ? device.stop() : device.load()}>
                {device.status === 'loading' ? 'Cancel' : device.saved?.complete ? 'Open saved model' : 'Load model'}
              </button>}
            </div>
          ) : providerError && (
            <div className="device-info" role="alert">Couldn’t load your providers.
              <button className="underline" onClick={() => setProviderRefresh(n => n + 1)}>Retry</button>
            </div>
          )}

          {/* Messages Stream */}
          <div role="log" aria-label="Conversation" className="thread-stream flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {messages.map((msg, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className="thread-message" data-author={msg.role}
                >
                  {msg.excerpted && <p className="text-sm mb-2">Auralis used selected passages. Only these excerpts are saved with your question.</p>}
                  <MessageContent content={msg.content} />
                  {cloud && msg.meta && <div className="mt-3 text-xs space-y-1">
                    <p>{msg.meta.checked ? 'AI reviewed against these sources · Check important details' : 'No independent sources checked'}{msg.meta.searchFailed ? ' · Search unavailable' : ''}</p>
                    {msg.meta.sources?.map((s,i) => /^https:\/\/(en\.wikipedia\.org|compass\.rauias\.com)\//.test(s.url) &&
                      <a key={s.url} className="block underline" href={s.url} target="_blank" rel="noreferrer">[{i+1}] {s.title}</a>)}
                  </div>}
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
                  {local && device.partial ? <div className="whitespace-pre-wrap break-words min-w-0 text-sm">{device.partial}</div> : <Thinking>
                    {local ? 'Generating on your device...' : slowNotice
                      ? 'Still reasoning on cloud model (up to 90s)...'
                      : 'Generating response...'}
                  </Thinking>}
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
                {lastFailedMessages && !blocked && (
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
            {messages.length === 1 && messages[0].role === 'assistant' && !loading && !input && !attachedFile && (
              <div className="starter-row" role="group" aria-label="Start with a prompt">
                {['Explain a concept', 'Plan my revision', 'Quiz me'].map((topic, i) => (
                  <button type="button" key={topic} onClick={() => {
                    setInput(['Explain this concept with a worked example: ', 'Help me plan my revision for ', 'Quiz me one question at a time on '][i]);
                    composerRef.current?.focus();
                  }}>{topic}</button>
                ))}
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Composer */}
          <StudySources onUse={text => { setInput(value => value + text); composerRef.current?.focus(); }} />
          <form onSubmit={sendMessage} className="thread-composer space-y-2">
            {cloud && <label className="text-xs flex items-center gap-2"><input type="checkbox" checked={search} onChange={event => setSearch(event.target.checked)} />Search Wikipedia and check this answer · Sends the first 120 characters of your question</label>}
            {attachedFile && (
              <div className="inline-flex items-center space-x-2 px-2.5 py-1 rounded-md bg-violet-500/15 border border-violet-500/30 text-xs text-violet-200">
                <Paperclip className="w-3 h-3" />
                <span className="font-mono">{attachedFile.name}</span>
                <button type="button" aria-label="Remove attachment" onClick={() => setAttachedFile(null)} className="hover:text-white">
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
                ref={composerRef} rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                aria-label="Message Auralis" placeholder="Ask Auralis…"
                className="input-field resize-none py-2.5 flex-1"
              />

              <button
                type="submit"
                aria-label="Send message" disabled={blocked || loading || (!input.trim() && !attachedFile)}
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
