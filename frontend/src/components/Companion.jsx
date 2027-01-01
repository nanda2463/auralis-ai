import { useMotionPreference } from '../context/MotionPreferences';
import { Thinking } from './ui/MotionDetails';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUp, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNeural } from '../context/NeuralContext';
import { accountKey, readChatMode } from '../utils/accountStorage';
import { useDeviceChat } from '../utils/useDeviceChat';
import { localModels } from '../utils/localModels';
import { sendGeneralChat, sendTutor, formatAiChatError } from '../utils/aiChatApi';
import './companion.css';

const guidance = {
  '/': 'Try Study Studio for questions about your notes, or start a timer in Focus Mode.',
  '/signup': 'Create your account using an email you can access. You’ll need it for verification.',
  '/login': 'Use the email you registered with. If you forgot your password, you can reset it by email.',
  '/verify-otp': 'Check your inbox and spam folder. Enter the newest code only in the verification form.',
  '/forgot-password': 'Request a reset code with your registered email. Keep the code and your new password private.',
  '/study': 'Need a simpler explanation? Ask me here. For answers based on uploaded files, use Ask Notes.',
  '/focus': 'What do you want to finish in this session?',
  '/planner': 'Tell me your deadline and the time you have available.',
  '/ai-models': 'Choose a provider and verify it in AI Model Manager. Never paste a key into chat.',
  '/journal': 'Want a reflection prompt? Your journal stays out of this chat.',
};

function Face({ state }) {
  return <span className="companion-face" data-state={state} aria-hidden="true">
    <span className="companion-glass"><i /><i /></span>
  </span>;
}

export default function Companion({ children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return <Orb key={JSON.stringify([pathname, user?.id ?? user?._id, !!user])}
    user={user} signedIn={!!user} path={pathname}>{children}</Orb>;
}

function Orb({ children, user, signedIn, path }) {
  const [mode, setMode] = useState(null);
  const local = mode === 'device';
  const device = useDeviceChat(local);
  const blocked = local && device.status !== 'ready';
  const { coreState } = useNeural();
  const trigger = useRef(null);
  const dialog = useRef(null);
  const start = useRef(null);
  const { quiet } = useMotionPreference();
  const request = useRef(null);
  const transcript = useRef(null);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [messages, busy, error]);

  useEffect(() => {
    if (children || quiet) return;
    const el = trigger.current;
    let frame = 0;
    let x, y;
    const follow = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      const dx = x - rect.left - rect.width / 2;
      const dy = y - rect.top - rect.height / 2;
      const length = Math.hypot(dx, dy, 75);
      el.style.setProperty('--eye-x', (dx / length * 3.2) + 'px');
      el.style.setProperty('--eye-y', (dy / length * 2.2) + 'px');
    };
    const move = event => {
      if (event.pointerType === 'touch' || !event.isPrimary) return;
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(follow);
    };
    window.addEventListener('pointermove', move, { passive: true, capture: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move, true);
    };
  }, [children, quiet]);

  const close = () => {
    request.current?.abort();
    if (local) device.stop();
    setMode(null);
    request.current = null;
    setBusy(false);
    setMessages([]);
    setDraft('');
    setError('');
  };

  const send = async event => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || request.current || !signedIn || !mode || blocked) return;
    const controller = new AbortController();
    request.current = controller;
    const next = [...messages, { role: 'user', content: text }];
    setMessages(next);
    setError('');
    setDraft('');
    setBusy(true);
    try {
      const history = next.slice(-9);
      const data = mode === 'tutor' ? await sendTutor(history, controller.signal, true)
        : local ? await device.ask(history, controller.signal)
        : await sendGeneralChat({ messages: history.map(({role, content}) => ({role, content})), signal: controller.signal,
          systemPrompt: 'Answer directly and concisely. Give a useful next step when appropriate.' });
      if (controller.signal.aborted) return;
      if (typeof data.reply !== 'string' || !data.reply.trim()) throw new Error('Empty reply');
      setMessages([...next, { role: 'assistant', content: data.reply, sources: mode === 'tutor' ? data.sources : undefined }].slice(-20));
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessages(messages);
      setDraft(text);
      setError(local ? 'The device model stopped. Reload it to retry.' : formatAiChatError(err));
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  };

  const state = busy ? 'processing' : error ? 'error' : coreState;
  return <>
    <button type="button" className={children ? 'companion-hero' : 'companion-trigger'}
      ref={trigger} aria-haspopup="dialog" aria-label={signedIn ? 'Ask Auralis' : 'Get help from Auralis'}
      title={signedIn ? 'Ask Auralis' : 'Get help from Auralis'}
      onPointerDown={e => { start.current = [e.clientX, e.clientY]; }}
      onClick={e => {
        if (e.detail && start.current && Math.hypot(e.clientX - start.current[0], e.clientY - start.current[1]) > 7) return;
        if (signedIn) setMode(readChatMode(accountKey(user, 'conversations')));
        dialog.current.showModal();
      }}>
      {children || <Face state={state} />}
      {!children && signedIn && path !== '/' && <span className="companion-caption">Ask Auralis</span>}
    </button>
    {createPortal(<dialog ref={dialog} className="companion-dialog" aria-labelledby="companion-title"
      onClose={close} onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="companion-body">
        <header><Face state={state} /><h2 id="companion-title">{signedIn ? 'Ask Auralis' : 'Auralis • Help'}</h2>
          <button type="button" aria-label="Close companion" onClick={() => dialog.current.close()}><X size={19} /></button>
        </header>
        <div className="companion-messages" ref={transcript} role="log" aria-label="Quick conversation">
          <p>{guidance[path] || 'What can I help you work through?'}</p>
          {messages.map((m, i) => <p key={i} data-role={m.role}>{m.content}
            {m.sources?.map(({ title, url }, index) => <span key={index} className="block text-xs">
              <a href={url} target="_blank" rel="noopener noreferrer" className="underline">[{index + 1}] {title}</a>
            </span>)}</p>)}
          {busy && local && device.partial ? <p>{device.partial}</p> : busy && <p><Thinking>Thinking…</Thinking></p>}
          {error && <p role="alert">{error} <Link onClick={() => dialog.current.close()} to={mode === "provider" ? "/ai-models" : "/chat"}>{mode === "provider" ? "AI Model Manager" : "AI Assistant"}</Link></p>}
        </div>
        {signedIn ? <>
          {blocked && <div>
            <p>{device.message || (device.status === "loading" && device.progress) || localModels[device.model].label}</p>
            {device.status !== 'loading' && <button type="button" className="btn-secondary companion-load" onClick={() => device.load()}>
              Load on device ({localModels[device.model].size} on first use)
            </button>}
          </div>}
          <form onSubmit={send}>
            <input aria-label="Quick question" placeholder="Ask a question…" value={draft}
              maxLength={2000} readOnly={busy} onChange={e => setDraft(e.target.value)} />
            <button type="submit" aria-label="Send quick question" disabled={blocked || busy || !draft.trim()}><ArrowUp size={19} /></button>
          </form>
          <small>{local ? 'On this device' : mode === 'provider' ? 'My provider · Charges may apply' : 'Free cloud tutor'} · <Link to="/chat" onClick={() => dialog.current.close()}>Change mode in AI Assistant</Link>. Closing clears this chat.</small>
        </> : <Link to={path === '/login' ? '/forgot-password' : '/login'}>{path === '/login' ? 'Reset password' : 'Sign in to ask a question'}</Link>}
      </div>
    </dialog>, document.body)}
  </>;
}
