import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { HeartPulse } from 'lucide-react';
import axios from 'axios';
import { SurfaceCard } from './ui/DesignSystem';

const moods = ['happy', 'excited', 'calm', 'neutral', 'sad', 'stressed', 'anxious', 'tired', 'overwhelmed'];

export default function AwarenessCheckIn({ focus, standalone, onSaved }) {
  const [open, setOpen] = useState(Boolean(standalone));
  const [mood, setMood] = useState('');
  const [state, setState] = useState('idle');
  const busy = state === 'saving';

  async function save() {
    if (!mood || busy) return;
    setState('saving');
    try {
      const response = await axios.post('/api/mood', { mood });
      if (!response.data?.success) throw new Error();
    } catch {
      setState('error');
      return;
    }
    setState('saved');
    setMood('');
    onSaved?.();
  }

  return (
    <SurfaceCard hover={false} className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold text-white">
          <HeartPulse size={19} aria-hidden="true" />
          {standalone ? 'Manual check-in' : 'Auralis Awareness'}
        </h2>
        <div className="flex flex-wrap items-center gap-4 text-sm">
          {!standalone && (
            <Link to="/mood" target={focus ? '_blank' : undefined} rel="noopener" className="underline underline-offset-4">
              Optional camera{focus && ' (new tab)'}
            </Link>
          )}
          <button type="button" className="btn-secondary" aria-expanded={open}
            onClick={() => setOpen(!open)}>{open ? 'Close check-in' : 'Check in manually'}</button>
        </div>
      </div>
      {open && (
        <fieldset disabled={busy} className="mt-4">
          <legend className="text-sm text-slate-300">How are you feeling right now?</legend>
          <div className="flex flex-wrap gap-2 my-3">
            {moods.map(value => (
              <button key={value} type="button" aria-pressed={value === mood}
                className={value === mood ? 'btn-primary' : 'btn-secondary'}
                onClick={() => { setMood(value); setState('idle'); }}>
                {value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </div>
          <button type="button" disabled={!mood || busy} onClick={save}
            className="btn-primary disabled:opacity-50">{busy ? 'Saving...' : 'Save check-in'}</button>
          {state === 'saved' && <p role="status" className="mt-3 text-sm">Saved to your mood history.</p>}
          {state === 'error' && <p role="alert" className="mt-3 text-sm">Could not confirm your check-in. Check your history before trying again.</p>}
        </fieldset>
      )}
    </SurfaceCard>
  );
}
