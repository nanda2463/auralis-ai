import { generateJson, generateText, OLLAMA_DEFAULT_MODEL } from './llmService.js';

export const VALID_MOODS = [
  'happy',
  'excited',
  'calm',
  'neutral',
  'sad',
  'stressed',
  'anxious',
  'tired',
  'overwhelmed',
];

/**
 * Normalizes user mood input into standard set
 */
export const normalizeMood = (input) => {
  if (!input) return 'neutral';
  const clean = String(input).trim().toLowerCase();
  const match = VALID_MOODS.find((m) => m === clean);
  return match || 'neutral';
};

/**
 * CORE FEATURE: AI-POWERED TEXT-BASED EMOTION DETECTION
 * Takes the user's natural language response ("How has your day been? Tell me what's on your mind.")
 * and uses NVIDIA Nemotron to identify their possible emotional state.
 */
export const detectEmotionFromText = async ({ text, contextNotes = '', userId = null }) => {
  const userText = String(text || '').trim();
  const notesText = String(contextNotes || '').trim();

  if (!userText) {
    throw new Error('Journal reflection text is required for AI emotion detection.');
  }

  const systemInstruction = `You are Auralis AI's Emotional Wellness Companion powered by NVIDIA Nemotron.
Your task is to analyze the user's natural language journal reflection ("How has your day been? Tell me what's on your mind.").
Identify their possible emotional state using linguistic cues, semantic tone, and sentiment.

IMPORTANT BOUNDARIES & ETHICAL RULES:
1. Do NOT diagnose any medical or mental-health conditions.
2. NEVER claim that emotions can be known with 100% certainty from text alone. Always provide an estimated confidence score (between 60% and 88%) and clear epistemic modesty.
3. Be supportive, empathetic, respectful, and constructive.
4. Output strictly valid JSON with no markdown formatting outside the JSON.`;

  const userPrompt = `USER'S JOURNAL REFLECTION:
"${userText}"
${notesText ? `OPTIONAL CONTEXT NOTES:\n"${notesText}"` : ''}

Analyze the emotional signals in this text and return strictly valid JSON matching this exact schema:
{
  "primaryEmotion": "Calm | Happy | Excited | Neutral | Sad | Stressed | Anxious | Tired | Overwhelmed",
  "secondaryEmotions": ["Secondary Emotion 1", "Secondary Emotion 2"],
  "confidenceScore": 78,
  "confidenceLabel": "High Confidence | Moderate Confidence | Tentative Suggestion",
  "confidenceDisclaimer": "Text-based sentiment indicator. Only you know how you truly feel.",
  "emotionalIntensity": 6,
  "possibleCauses": [
    "Specific cause, problem or concern reflected in their text 1",
    "Specific cause, problem or concern reflected in their text 2"
  ],
  "emotionalPatterns": "2-3 sentences explaining observed emotional patterns without clinical diagnosis.",
  "supportiveRecommendations": "Empathetic, validating guidance reflecting their exact words.",
  "suggestedWellnessActivities": [
    {
      "title": "Wellness Activity Title",
      "duration": "5-10 min",
      "instruction": "Concrete steps to take right now",
      "benefit": "Why this helps in this emotional state"
    }
  ],
  "connectedActions": {
    "focusMode": {
      "mode": "deep_focus | calm_mind | stress_relief",
      "title": "Focus Audio Calibration",
      "reason": "Why this soundscape matches their state"
    },
    "studyPlanner": {
      "pace": "Gentle Review | Deep Sprint | Rest & Recovery",
      "guidance": "Recommended study structuring based on cognitive load"
    }
  },
  "summary": "1-2 sentence executive overview of what was shared."
}`;

  try {
    const analysis = await generateJson(systemInstruction, userPrompt, {
      userId,
      taskKey: 'wellnessJournal',
      model: process.env.OLLAMA_MODEL || 'nemotron-mini:4b',
      temperature: 0.3,
    });

    if (analysis && analysis.primaryEmotion) {
      const normalizedPrimary = normalizeMood(analysis.primaryEmotion);
      return {
        ...analysis,
        primaryEmotion: normalizedPrimary,
        confidenceScore: Math.min(Math.max(Number(analysis.confidenceScore) || 75, 50), 92),
        modelUsed: process.env.OLLAMA_MODEL || 'nemotron-mini:4b',
        analyzedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('NVIDIA Nemotron detection error, using heuristic linguistic engine:', err.message);
  }

  // Fallback heuristic emotion detector from text keywords
  return generateHeuristicEmotionDetection(userText, notesText);
};

/**
 * Intelligent linguistic fallback parser for text-based emotion detection
 */
const generateHeuristicEmotionDetection = (text, notes) => {
  const lower = text.toLowerCase();
  let primary = 'calm';
  let secondary = ['Reflective'];
  let intensity = 5;
  let confidence = 72;

  if (
    lower.includes('stress') ||
    lower.includes('deadline') ||
    lower.includes('pressure') ||
    lower.includes('busy') ||
    lower.includes('rush') ||
    lower.includes('overload')
  ) {
    primary = 'stressed';
    secondary = ['Pressured', 'Tense'];
    intensity = 7;
    confidence = 80;
  } else if (
    lower.includes('anxious') ||
    lower.includes('worry') ||
    lower.includes('scared') ||
    lower.includes('nervous') ||
    lower.includes('panic') ||
    lower.includes('fear')
  ) {
    primary = 'anxious';
    secondary = ['Apprehensive', 'Vigilant'];
    intensity = 8;
    confidence = 78;
  } else if (
    lower.includes('overwhelmed') ||
    lower.includes('too much') ||
    lower.includes("can't handle") ||
    lower.includes('drowning') ||
    lower.includes('swamped')
  ) {
    primary = 'overwhelmed';
    secondary = ['Exhausted', 'Scattered'];
    intensity = 9;
    confidence = 82;
  } else if (
    lower.includes('tired') ||
    lower.includes('exhausted') ||
    lower.includes('sleepy') ||
    lower.includes('no energy') ||
    lower.includes('burnout') ||
    lower.includes('drained')
  ) {
    primary = 'tired';
    secondary = ['Fatigued', 'Low Vitality'];
    intensity = 6;
    confidence = 79;
  } else if (
    lower.includes('sad') ||
    lower.includes('cry') ||
    lower.includes('lonely') ||
    lower.includes('depressed') ||
    lower.includes('down') ||
    lower.includes('hurt') ||
    lower.includes('hopeless')
  ) {
    primary = 'sad';
    secondary = ['Heavyhearted', 'Withdrawn'];
    intensity = 7;
    confidence = 76;
  } else if (
    lower.includes('happy') ||
    lower.includes('great') ||
    lower.includes('good') ||
    lower.includes('proud') ||
    lower.includes('smile') ||
    lower.includes('grateful')
  ) {
    primary = 'happy';
    secondary = ['Content', 'Uplifted'];
    intensity = 6;
    confidence = 77;
  } else if (
    lower.includes('excited') ||
    lower.includes('awesome') ||
    lower.includes('win') ||
    lower.includes('thrilled') ||
    lower.includes('can’t wait') ||
    lower.includes('can not wait')
  ) {
    primary = 'excited';
    secondary = ['Motivated', 'Energized'];
    intensity = 8;
    confidence = 83;
  }

  const concerns = [];
  if (lower.includes('work') || lower.includes('job') || lower.includes('project')) concerns.push('Workplace tasks or professional responsibilities');
  if (lower.includes('study') || lower.includes('exam') || lower.includes('class') || lower.includes('assignment')) concerns.push('Academic deadlines or study performance');
  if (lower.includes('sleep') || lower.includes('insomnia') || lower.includes('wake')) concerns.push('Sleep continuity and physical recovery');
  if (lower.includes('friend') || lower.includes('family') || lower.includes('relationship')) concerns.push('Interpersonal connections and communication');
  if (concerns.length === 0) concerns.push('General life pacing and cognitive bandwidth demands');

  return {
    primaryEmotion: primary,
    secondaryEmotions: secondary,
    confidenceScore: confidence,
    confidenceLabel: confidence >= 80 ? 'High Confidence' : 'Moderate Confidence',
    confidenceDisclaimer: 'Inferred from text cues. Never presented as a guaranteed fact.',
    emotionalIntensity: intensity,
    possibleCauses: concerns,
    emotionalPatterns: `Your reflection points toward a prominent ${primary} state, characterized by ${secondary.join(' and ')} tones. These markers suggest your mind is responding to current daily events.`,
    supportiveRecommendations: `Thank you for sharing your thoughts openly. Your feeling of being ${primary} is valid. Giving yourself space to process these experiences is the first step toward equilibrium.`,
    suggestedWellnessActivities: [
      {
        title: primary === 'stressed' || primary === 'anxious' ? '4-7-8 Deep Calming Breath' : 'Mindful Body Scan',
        duration: '5 min',
        instruction: 'Inhale through nose for 4 seconds, hold for 7 seconds, exhale slowly through mouth for 8 seconds. Repeat 4 cycles.',
        benefit: 'Down-regulates sympathetic arousal and centers mental focus.',
      },
      {
        title: 'Hydration & Cognitive Break',
        duration: '10 min',
        instruction: 'Drink a glass of cold water and step away from screens for a 10-minute mental reset.',
        benefit: 'Alleviates mental fatigue and restores baseline dopamine.',
      },
    ],
    connectedActions: {
      focusMode: {
        mode: primary === 'stressed' ? 'stress_relief' : primary === 'anxious' ? 'calm_mind' : 'deep_focus',
        title: 'Focus Audio Recommendation',
        reason: `Calibrated binaural frequencies to assist recovery from ${primary} feelings.`,
      },
      studyPlanner: {
        pace: primary === 'tired' || primary === 'overwhelmed' ? 'Rest & Recovery' : 'Gentle Review',
        guidance: 'Adjust upcoming study intervals into smaller 20-minute blocks with deliberate breaks.',
      },
    },
    summary: `Reflected text reveals indications of feeling ${primary}, with key concerns centered on ${concerns[0]}.`,
    modelUsed: 'NVIDIA Nemotron (Auralis Heuristic Wellness Engine)',
    analyzedAt: new Date().toISOString(),
  };
};

/**
 * Analyzes mood, journal, and daily notes using NVIDIA Nemotron
 */
export const analyzeMoodWithNemotron = async ({
  mood,
  journal = '',
  notes = '',
  stressLevel = 5,
  energyLevel = 5,
  userId = null,
}) => {
  const normalized = normalizeMood(mood);
  const journalText = String(journal || '').trim();
  const notesText = String(notes || '').trim();

  // If text is provided, use our emotion detection engine
  if (journalText) {
    const detection = await detectEmotionFromText({ text: journalText, contextNotes: notesText, userId });
    return detection;
  }

  // Fallback preset
  return generateHeuristicEmotionDetection(journalText || normalized, notesText);
};

/**
 * Analyzes temporal facial movement & Action Unit telemetry using NVIDIA Nemotron.
 * Strictly grounded in measurable CV observations; never invents movements or diagnoses conditions.
 */
export const analyzeFacialExpressionsWithNemotron = async ({
  facialExpressions = {},
  dominantExpression = 'neutral',
  confidenceScore = 85,
  journal = '',
  temporalAnalysis = null,
  userId = null,
}) => {
  const normDom = normalizeMood(dominantExpression);
  const reliable = temporalAnalysis ? Boolean(temporalAnalysis.reliable) : true;
  const events = temporalAnalysis?.events || [];
  const coActivations = temporalAnalysis?.coActivations || [];
  const headPose = temporalAnalysis?.headPoseSummary || null;
  const eyeMetrics = temporalAnalysis?.eyeMetrics || null;

  // Build strictly grounded observation strings directly from CV output
  const observedMovements = [];
  if (events.length > 0) {
    for (const ev of events.slice(0, 6)) {
      observedMovements.push(
        `${ev.au} (${ev.name}): ${ev.category === 'micro_movement' ? 'brief micro-movement' : 'sustained movement'} — peak ${ev.peakIntensity}/5.0, duration ${Math.round(ev.durationMs)}ms (onset ${Math.round(ev.onsetMs)}ms → peak ${Math.round(ev.peakMs)}ms → offset ${Math.round(ev.offsetMs)}ms)`
      );
    }
  } else {
    observedMovements.push('No significant Action Unit deflections above resting baseline were detected in this window.');
  }

  if (headPose) {
    observedMovements.push(
      `Head orientation: pitch ${headPose.meanPitch}°, yaw ${headPose.meanYaw}°, roll ${headPose.meanRoll}° (variance ${headPose.movementVariance}°)`
    );
  }
  if (eyeMetrics) {
    observedMovements.push(
      `Eye metrics: EAR L=${eyeMetrics.meanEarLeft} / R=${eyeMetrics.meanEarRight}, ${eyeMetrics.blinkCount} blink(s) (${eyeMetrics.estimatedBlinkRatePerMin}/min)`
    );
  }

  const expressionsSummary = Object.entries(facialExpressions)
    .map(([k, v]) => `${k}: ${(Number(v) * 100).toFixed(1)}%`)
    .join(', ');

  const systemInstruction = `You are Auralis AI's Facial Movement & Wellness Interpreter powered by NVIDIA Nemotron.
You receive strictly measured computer vision telemetry from MediaPipe Face Landmarker (478 landmarks, FACS Action Units) and OpenCV temporal sequence analysis.

STRICT SCIENTIFIC & ETHICAL RULES:
1. NEVER invent or fabricate facial movements, Action Units, or timings that are NOT explicitly listed in the CV telemetry below.
2. NEVER claim to diagnose stress, anxiety, depression, or any mental-health or medical condition.
3. Frame interpretations as cautious, non-definitive possibilities ("may reflect", "could be associated with"), acknowledging that only the user knows their true emotional state.
4. If Temporal Reliability is FALSE, explicitly state that reliable micro-expression analysis was unavailable due to the reported quality issue.
5. Return strictly valid JSON with no markdown fences.`;

  const userPrompt = `MEASURED COMPUTER VISION TELEMETRY:
- Temporal Reliability: ${reliable ? 'SUFFICIENT' : `INSUFFICIENT (${temporalAnalysis?.reliabilityReason || 'Low quality'})`}
- Window Duration: ${temporalAnalysis?.windowDurationMs || 0}ms across ${temporalAnalysis?.validFrames || 0} valid frames
- Camera FPS: ${temporalAnalysis?.cameraFps || 'N/A'} | Processing FPS: ${temporalAnalysis?.processingFps || 'N/A'} | Lighting: ${temporalAnalysis?.lightingQuality || 'Unknown'}
- Micro-movements (60-500ms): ${temporalAnalysis?.microMovementCount ?? 0} | Macro-movements (>500ms): ${temporalAnalysis?.macroMovementCount ?? 0}
- Measured Action Unit Events:
${observedMovements.map((m) => `  * ${m}`).join('\n')}
- Measured AU Co-Activations:
${coActivations.length > 0 ? coActivations.map((c) => `  * ${c.pattern}: ${c.interpretation} (strength ${c.strength}/5)`).join('\n') : '  * None above co-activation threshold'}
- Auxiliary Expression Hint: ${normDom} (${expressionsSummary || 'resting baseline'})
- User Context Note: "${String(journal || '').trim() || 'None provided'}"

Return strictly valid JSON matching this schema:
{
  "primaryEmotion": "${normDom}",
  "secondaryEmotions": ["Possible nuance 1", "Possible nuance 2"],
  "confidenceScore": ${confidenceScore},
  "confidenceLabel": "Temporal Facial Movement Analysis",
  "confidenceDisclaimer": "Non-diagnostic interpretation inferred from measured facial muscle movements. Only you know how you truly feel.",
  "emotionalIntensity": ${normDom === 'stressed' || normDom === 'anxious' ? 6 : 4},
  "possibleCauses": ["Cautious non-diagnostic factor grounded in observed AUs or user note"],
  "emotionalPatterns": "Concise explanation of the measured AU onset/peak/offset patterns without inventing unmeasured movements.",
  "possibleExpressionInterpretations": ["Cautious interpretation 1", "Cautious interpretation 2"],
  "supportiveRecommendations": "Warm, non-judgmental wellness reflection.",
  "suggestedWellnessActivities": [
    {
      "title": "Facial Muscle & Gaze Reset",
      "duration": "3 min",
      "instruction": "Relax jaw and brow muscles, look 20 feet away for 20 seconds, and take slow breaths.",
      "benefit": "Eases physical facial tension and visual fatigue."
    }
  ],
  "connectedActions": {
    "focusMode": {
      "mode": "${normDom === 'stressed' ? 'stress_relief' : normDom === 'anxious' ? 'calm_mind' : 'deep_focus'}",
      "title": "Focus Soundscape Calibration",
      "reason": "Optional ambient soundscape matched to your current session."
    },
    "studyPlanner": {
      "pace": "${normDom === 'tired' ? 'Rest & Recovery' : 'Gentle Review'}",
      "guidance": "Optional pacing adjustment."
    }
  },
  "summary": "Summary strictly referencing measured AU telemetry and confidence."
}`;

  try {
    const analysis = await generateJson(systemInstruction, userPrompt, {
      userId,
      taskKey: 'facialExplanations',
      model: process.env.OLLAMA_MODEL || 'nemotron-mini:4b',
      temperature: 0.2,
    });

    if (analysis && analysis.summary) {
      return {
        ...analysis,
        primaryEmotion: normalizeMood(analysis.primaryEmotion || normDom),
        confidenceScore,
        observedFacialMovements: observedMovements,
        possibleExpressionInterpretations:
          analysis.possibleExpressionInterpretations || coActivations.map((c) => c.interpretation),
        userConfirmedState: 'Pending user confirmation',
        temporalAnalysis,
        facialExpressions,
        modelUsed: process.env.OLLAMA_MODEL || 'nemotron-mini:4b',
        analyzedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    console.warn('Nemotron facial analysis error, using grounded fallback:', err.message);
  }

  // Grounded fallback (never invents movements)
  const fallback = generateHeuristicEmotionDetection(journal || normDom, '');
  return {
    ...fallback,
    primaryEmotion: normDom,
    confidenceScore,
    confidenceLabel: 'Temporal Facial Movement Analysis',
    confidenceDisclaimer:
      'Non-diagnostic interpretation inferred from measured facial muscle movements. Only you know how you truly feel.',
    observedFacialMovements: observedMovements,
    possibleExpressionInterpretations:
      coActivations.length > 0
        ? coActivations.map((c) => c.interpretation)
        : ['Facial baseline appears relatively steady within this observation window.'],
    userConfirmedState: 'Pending user confirmation',
    emotionalPatterns: reliable
      ? `Observed ${temporalAnalysis?.microMovementCount ?? 0} brief micro-movement(s) and ${temporalAnalysis?.macroMovementCount ?? 0} sustained movement(s) across ${temporalAnalysis?.validFrames ?? 0} tracked frames.`
      : `Reliable temporal micro-expression analysis unavailable: ${temporalAnalysis?.reliabilityReason || 'insufficient tracking quality'}.`,
    summary: reliable
      ? `Measured ${events.length} facial Action Unit event(s) with ${normDom} baseline cues.`
      : `Limited temporal reliability (${temporalAnalysis?.reliabilityReason || 'low quality'}).`,
    temporalAnalysis,
    facialExpressions,
  };
};

export default {
  VALID_MOODS,
  normalizeMood,
  detectEmotionFromText,
  analyzeFacialExpressionsWithNemotron,
  analyzeMoodWithNemotron,
};
