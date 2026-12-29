import { createContext, useContext, useLayoutEffect, useState } from 'react';
import { MotionConfig } from 'framer-motion';

const Preferences = createContext();
export const useMotionPreference = () => useContext(Preferences);

export function MotionPreferences({ children }) {
  const [preference, setPreference] = useState(() => document.documentElement.dataset.motionChoice || 'full');
  const [query] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)'));
  const [systemQuiet, setSystemQuiet] = useState(query.matches);
  const quiet = preference === 'system' ? systemQuiet : preference === 'reduced';

  useLayoutEffect(() => {
    const sync = () => setSystemQuiet(query.matches);
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, [query]);

  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    dataset.motionChoice = preference;
    dataset.motion = quiet ? 'reduced' : 'full';
    try { localStorage.setItem('auralis-motion-v2', preference); } catch { /* Session only. */ }
  }, [quiet, preference]);

  return <Preferences.Provider value={{ quiet, preference, setPreference }}>
    <MotionConfig reducedMotion={quiet ? 'always' : 'never'}>{children}</MotionConfig>
  </Preferences.Provider>;
}

export function MotionSelect() {
  const { preference, setPreference } = useMotionPreference();
  return (
    <select aria-label="Interface motion" value={preference} onChange={event => setPreference(event.target.value)}>
      <option value="full">Full motion</option>
      <option value="system">System</option>
      <option value="reduced">Reduced motion</option>
    </select>
  );
}
