import MoodEntry from '../models/MoodEntry.js';
import FocusModeSession from '../models/FocusModeSession.js';
import VoiceAnalysis from '../models/VoiceAnalysis.js';
import User from '../models/User.js';

const SOUND_CATALOG = {
  rain_sounds: {
    type: 'rain_sounds',
    title: 'Gentle Rain',
    description: 'Soothing rainfall to calm your nervous system',
    icon: '🌧️',
  },
  binaural_beats: {
    type: 'binaural_beats',
    title: 'Deep Focus Beats',
    description: 'Binaural frequencies for sustained concentration',
    icon: '🎧',
  },
  meditation_music: {
    type: 'meditation_music',
    title: 'Meditation Flow',
    description: 'Soft ambient tones for mindful relaxation',
    icon: '🧘',
  },
  productivity_music: {
    type: 'productivity_music',
    title: 'Productivity Pulse',
    description: 'Upbeat rhythms to boost energy and output',
    icon: '⚡',
  },
  breathing_audio: {
    type: 'breathing_audio',
    title: 'Breathing Guide',
    description: 'Guided breath patterns to ease anxiety',
    icon: '🌬️',
  },
};

export const getSoundRecommendation = async (userId) => {
  const user = await User.findById(userId);
  const recentMoods = await MoodEntry.find({ userId })
    .sort({ createdAt: -1 })
    .limit(10);

  const recentFocus = await FocusModeSession.find({ userId, completed: true })
    .sort({ createdAt: -1 })
    .limit(5);

  const recentVoice = await VoiceAnalysis.findOne({ userId }).sort({ createdAt: -1 });

  const moodCounts = {};
  recentMoods.forEach((m) => {
    moodCounts[m.mood] = (moodCounts[m.mood] || 0) + 1;
  });

  const dominantMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0]
    || user?.currentMood
    || 'calm';

  const avgStress =
    recentMoods.length > 0
      ? recentMoods.reduce((s, m) => s + m.stressLevel, 0) / recentMoods.length
      : 5;

  const incompleteFocus = recentFocus.filter((f) => !f.completed).length;
  const voiceStress = recentVoice?.scores?.stress || 0;

  let soundKey = 'meditation_music';
  let reason = 'Based on your recent calm patterns, meditation music will help you stay centered.';

  if (dominantMood === 'stressed' || avgStress >= 7 || voiceStress > 0.6) {
    soundKey = 'rain_sounds';
    reason = 'You seem stressed lately. Rain sounds can help lower cortisol and ease tension.';
  } else if (dominantMood === 'anxious' || avgStress >= 5) {
    soundKey = 'breathing_audio';
    reason = 'Anxiety detected in your mood history. Try guided breathing to reset your nervous system.';
  } else if (dominantMood === 'sad') {
    soundKey = 'meditation_music';
    reason = 'Gentle meditation tones can support emotional recovery and self-compassion.';
  } else if (incompleteFocus >= 2 || dominantMood === 'focused') {
    soundKey = 'binaural_beats';
    reason = 'Your focus sessions suggest you need deeper concentration. Binaural beats can help.';
  } else if (dominantMood === 'happy' || (recentVoice?.scores?.energy || 0) > 0.6) {
    soundKey = 'productivity_music';
    reason = 'High energy detected! Channel it with productivity-focused rhythms.';
  } else if (recentFocus.length === 0) {
    soundKey = 'binaural_beats';
    reason = 'Start your focus journey with deep focus beats to build momentum.';
  }

  return {
    ...SOUND_CATALOG[soundKey],
    reason,
    dominantMood,
    avgStress: Math.round(avgStress * 10) / 10,
  };
};
