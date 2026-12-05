import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { useAuth } from './AuthContext';
import { ENVIRONMENT_MAP } from '../environments/environmentRegistry';
import { playMixedAmbientAudio, stopMixedAmbientAudio } from '../utils/audioEngine';

const EnvironmentContext = createContext();

export const useEnvironment = () => {
  const ctx = useContext(EnvironmentContext);
  if (!ctx) throw new Error('useEnvironment must be used within EnvironmentProvider');
  return ctx;
};

const DEFAULT_PREFS = {
  activeEnvironmentId: 'cosmic_universe',
  customBackgroundUrl: null,
  isAnimated: true,
  brightness: 0.9,
  animationIntensity: 0.75,
  accentColor: '#38bdf8',
  particlesEnabled: true,
  ambientAudioEnabled: false,
  soundMix: {},
  contextAwareEnabled: false,
  contextEnvironments: {
    dashboard: 'cosmic_universe',
    study: 'cozy_library',
    focus: 'rainy_window',
    vision: 'cyberpunk_city',
    journal: 'zen_garden',
  },
  aiAutoRecommend: true,
};

export const EnvironmentProvider = ({ children }) => {
  const { user } = useAuth();
  const [preferences, setPreferences] = useState(DEFAULT_PREFS);
  const [presets, setPresets] = useState([]);
  const [loading, setLoading] = useState(false);

  const fetchPreferences = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const res = await axios.get('/api/environments/preferences');
      if (res.data?.success && res.data?.data) {
        setPreferences({ ...DEFAULT_PREFS, ...res.data.data.preferences });
        setPresets(res.data.data.presets || []);
      }
    } catch {
      // Keep defaults
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchPreferences();
  }, [fetchPreferences]);

  // Sync ambient audio mixer whenever preferences change
  useEffect(() => {
    if (preferences.ambientAudioEnabled) {
      playMixedAmbientAudio(preferences.soundMix || {});
    } else {
      stopMixedAmbientAudio();
    }
    return () => stopMixedAmbientAudio();
  }, [preferences.ambientAudioEnabled, preferences.soundMix]);

  const updatePreferences = async (patch) => {
    const optimistic = { ...preferences, ...patch };
    setPreferences(optimistic);
    if (!user) return optimistic;
    try {
      const res = await axios.put('/api/environments/preferences', patch);
      if (res.data?.data?.preferences) {
        const saved = { ...DEFAULT_PREFS, ...res.data.data.preferences };
        setPreferences(saved);
        return saved;
      }
    } catch (err) {
      console.error('Failed to save environment preferences:', err);
    }
    return optimistic;
  };

  const resetPreferences = async () => {
    setPreferences(DEFAULT_PREFS);
    if (!user) return;
    try {
      const res = await axios.post('/api/environments/reset');
      if (res.data?.data?.preferences) {
        setPreferences({ ...DEFAULT_PREFS, ...res.data.data.preferences });
      }
    } catch (err) {
      console.error('Failed to reset environment preferences:', err);
    }
  };

  const uploadCustomBackground = async (file) => {
    const formData = new FormData();
    formData.append('background', file);
    const res = await axios.post('/api/environments/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    if (res.data?.data?.preferences) {
      setPreferences({ ...DEFAULT_PREFS, ...res.data.data.preferences });
    }
    return res.data?.data?.customBackgroundUrl;
  };

  const savePreset = async (name) => {
    const res = await axios.post('/api/environments/presets', {
      name,
      config: {
        activeEnvironmentId: preferences.activeEnvironmentId,
        customBackgroundUrl: preferences.customBackgroundUrl,
        isAnimated: preferences.isAnimated,
        brightness: preferences.brightness,
        animationIntensity: preferences.animationIntensity,
        accentColor: preferences.accentColor,
        particlesEnabled: preferences.particlesEnabled,
        ambientAudioEnabled: preferences.ambientAudioEnabled,
        soundMix: preferences.soundMix,
      },
    });
    if (res.data?.data?.preset) {
      setPresets((prev) => [res.data.data.preset, ...prev]);
    }
    return res.data?.data?.preset;
  };

  const applyPreset = async (preset) => {
    if (!preset?.config) return;
    return updatePreferences(preset.config);
  };

  const deletePreset = async (id) => {
    await axios.delete(`/api/environments/presets/${id}`);
    setPresets((prev) => prev.filter((p) => p.id !== id));
  };

  const triggerSurpriseMe = async (currentActivity = 'dashboard') => {
    const res = await axios.post('/api/environments/surprise', { currentActivity });
    return res.data?.data?.surprise;
  };

  const requestAiRecommendation = async ({ selectedMood, journalText = '', activityMode = 'study' }) => {
    const res = await axios.post('/api/environments/recommend', {
      selectedMood,
      journalText,
      activityMode,
    });
    return res.data?.data?.recommendation;
  };

  const resolveEnvironmentForPath = (pathname = '') => {
    let envId = preferences.activeEnvironmentId;
    if (preferences.contextAwareEnabled && preferences.contextEnvironments) {
      if (pathname.startsWith('/study')) envId = preferences.contextEnvironments.study || envId;
      else if (pathname.startsWith('/focus')) envId = preferences.contextEnvironments.focus || envId;
      else if (pathname.startsWith('/mood')) envId = preferences.contextEnvironments.vision || envId;
      else if (pathname.startsWith('/journal')) envId = preferences.contextEnvironments.journal || envId;
      else if (pathname.startsWith('/dashboard')) envId = preferences.contextEnvironments.dashboard || envId;
    }
    return ENVIRONMENT_MAP[envId] || ENVIRONMENT_MAP.cosmic_universe;
  };

  return (
    <EnvironmentContext.Provider
      value={{
        preferences,
        presets,
        loading,
        updatePreferences,
        resetPreferences,
        uploadCustomBackground,
        savePreset,
        applyPreset,
        deletePreset,
        triggerSurpriseMe,
        requestAiRecommendation,
        resolveEnvironmentForPath,
      }}
    >
      {children}
    </EnvironmentContext.Provider>
  );
};
