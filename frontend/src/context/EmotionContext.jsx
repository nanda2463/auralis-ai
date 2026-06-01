import { createContext, useContext, useState, useCallback } from 'react';

const EmotionContext = createContext();

export const MOOD_THEMES = {
  calm: {
    gradient: 'from-slate-900 via-teal-900/40 to-slate-900',
    accent: 'teal',
    glow: 'rgba(45, 212, 191, 0.3)',
    particles: '#2dd4bf',
  },
  stressed: {
    gradient: 'from-slate-950 via-red-950/50 to-slate-900',
    accent: 'red',
    glow: 'rgba(239, 68, 68, 0.2)',
    particles: '#f87171',
    rain: true,
  },
  happy: {
    gradient: 'from-slate-900 via-amber-900/30 to-purple-900',
    accent: 'amber',
    glow: 'rgba(251, 191, 36, 0.4)',
    particles: '#fbbf24',
    glowEffect: true,
  },
  focused: {
    gradient: 'from-slate-900 via-indigo-900/50 to-slate-900',
    accent: 'indigo',
    glow: 'rgba(99, 102, 241, 0.3)',
    particles: '#818cf8',
  },
  anxious: {
    gradient: 'from-slate-950 via-orange-950/40 to-slate-900',
    accent: 'orange',
    glow: 'rgba(251, 146, 60, 0.25)',
    particles: '#fb923c',
    rain: true,
  },
  sad: {
    gradient: 'from-slate-950 via-blue-950/50 to-slate-900',
    accent: 'blue',
    glow: 'rgba(96, 165, 250, 0.2)',
    particles: '#60a5fa',
  },
};

export const useEmotion = () => {
  const ctx = useContext(EmotionContext);
  if (!ctx) throw new Error('useEmotion must be used within EmotionProvider');
  return ctx;
};

export const EmotionProvider = ({ children }) => {
  const [mood, setMoodState] = useState('calm');

  const setMood = useCallback((newMood) => {
    const valid = Object.keys(MOOD_THEMES);
    setMoodState(valid.includes(newMood) ? newMood : 'calm');
  }, []);

  const theme = MOOD_THEMES[mood] || MOOD_THEMES.calm;

  return (
    <EmotionContext.Provider value={{ mood, setMood, theme }}>
      {children}
    </EmotionContext.Provider>
  );
};
