const MOOD_KEYWORDS = {
  stressed: ['stress', 'anxious', 'overwhelm', 'pressure', 'worried', 'tense'],
  anxious: ['anxious', 'nervous', 'panic', 'fear', 'uneasy'],
  sad: ['sad', 'lonely', 'depressed', 'down', 'hurt', 'grief'],
  happy: ['happy', 'grateful', 'excited', 'joy', 'great', 'wonderful'],
  calm: ['calm', 'peaceful', 'relaxed', 'okay', 'fine', 'balanced'],
  focused: ['focus', 'productive', 'work', 'goal', 'plan'],
};

export const generateReflection = (messages = []) => {
  const text = messages.map((m) => m.content || m).join(' ').toLowerCase();

  let mood = 'neutral';
  let maxScore = 0;
  Object.entries(MOOD_KEYWORDS).forEach(([m, words]) => {
    const score = words.filter((w) => text.includes(w)).length;
    if (score > maxScore) {
      maxScore = score;
      mood = m;
    }
  });

  const stressLevel = mood === 'stressed' || mood === 'anxious' ? 7 : mood === 'sad' ? 6 : mood === 'happy' ? 2 : 4;

  const emotionalState =
    mood === 'stressed'
      ? 'Elevated stress with signs of mental overload'
      : mood === 'anxious'
      ? 'Heightened worry with difficulty settling'
      : mood === 'sad'
      ? 'Low mood with emotional heaviness'
      : mood === 'happy'
      ? 'Positive and uplifted emotional state'
      : mood === 'focused'
      ? 'Clear-minded and goal-oriented'
      : 'Balanced and reflective emotional state';

  const positiveObservations = [];
  if (text.includes('thank') || text.includes('grateful')) {
    positiveObservations.push('You expressed gratitude, which supports emotional resilience.');
  }
  if (messages.length >= 3) {
    positiveObservations.push('You engaged deeply in self-reflection through conversation.');
  }
  if (mood === 'happy' || mood === 'calm') {
    positiveObservations.push('Your language suggests emotional awareness and stability.');
  }
  if (positiveObservations.length === 0) {
    positiveObservations.push('You took time to check in with yourself — that itself is meaningful.');
  }

  const recommendations = [];
  if (mood === 'stressed' || mood === 'anxious') {
    recommendations.push('Try a 5-minute breathing exercise in Focus Mode → Stress Relief.');
    recommendations.push('Listen to rain sounds before your next work block.');
  } else if (mood === 'sad') {
    recommendations.push('Journal one thing you appreciate today, however small.');
    recommendations.push('Consider a short Calm Mind focus session.');
  } else if (mood === 'focused') {
    recommendations.push('Channel this energy with a 25-minute Deep Focus session.');
  } else {
    recommendations.push('Maintain momentum with a daily mood check-in.');
    recommendations.push('Explore meditation music during breaks.');
  }

  const summary = `After your session, you appeared ${mood} with a stress level of ${stressLevel}/10. ${emotionalState}. ${
    messages.length
  } messages were exchanged, revealing patterns worth noting for your wellness journey.`;

  return {
    summary,
    mood,
    emotionalState,
    stressLevel,
    positiveObservations,
    recommendations,
  };
};
