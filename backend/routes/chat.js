import express from 'express';
import Reflection from '../models/Reflection.js';
import MoodEntry from '../models/MoodEntry.js';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';
import { generateReflection } from '../services/reflectionGenerator.js';
import { chatWithLlm } from '../services/llmService.js';

const router = express.Router();

const FALLBACK_RESPONSES = {
  stressed: [
    "I hear that you're feeling overwhelmed. Let's take this one breath at a time. What feels most urgent?",
    'Stress is a natural signal, not a failure. Would stepping back for a 2-minute reset help right now?',
  ],
  anxious: [
    "Anxiety can feel intense, but you are grounded in this moment. What is at the center of your thoughts?",
    'Your feelings are completely valid. Let us unpack what feels uncertain together.',
  ],
  sad: [
    "It is okay to feel low today. You do not have to carry everything by yourself.",
    'Thank you for opening up. Remember that small, steady steps still move you forward.',
  ],
  happy: [
    "That is wonderful to hear! What is fueling this positive flow for you right now?",
    'Celebrating these bright moments anchors healthy momentum. Tell me more!',
  ],
  calm: [
    "You sound centered and mindful today. That is an ideal state for deep work and clarity.",
    'Mindfulness is shining through. How can we best channel this calm focus today?',
  ],
  default: [
    "I'm here with you. Tell me what is on your mind and how your focus is feeling today.",
    'Thank you for checking in. What would give you the greatest sense of progress right now?',
  ],
};

router.post('/message', protect, async (req, res) => {
  try {
    const { message, history = [] } = req.body;
    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Message is required' });
    }

    const reflection = generateReflection([...history, { content: message }]);
    const mood = reflection.mood || 'calm';

    // Build context for Local LLM
    const systemPrompt = `You are Auralis AI, an empathetic cognitive load and focus companion.
The user is currently exhibiting signs of being "${mood}".
Guidelines:
- Acknowledge their emotional and cognitive state warmly and concisely (1-3 sentences).
- Offer practical, grounded advice for managing attention, focus, or stress.
- Be genuine, encouraging, and clear. Do not sound robotic or overly clinical.`;

    let reply = '';
    let meta = null;
    try {
      const messagesForLlm = [
        ...history.slice(-6).map((h) => ({
          role: h.role === 'assistant' ? 'assistant' : 'user',
          content: h.content || h.message || '',
        })),
        { role: 'user', content: message },
      ];

      const result = await chatWithLlm(messagesForLlm, systemPrompt, {
        userId: req.userId,
        taskKey: 'wellnessJournal',
        returnMeta: true,
      });
      reply = result?.content || '';
      meta = result;
    } catch (llmErr) {
      console.warn('AI wellness chat failed, using fallback:', llmErr.message);
    }

    let usedStaticFallback = false;
    if (!reply || !reply.trim() || meta?.executionSource === 'none') {
      const fallbackList = FALLBACK_RESPONSES[mood] || FALLBACK_RESPONSES.default;
      reply = fallbackList[Math.floor(Math.random() * fallbackList.length)];
      usedStaticFallback = true;
    }

    res.json({
      success: true,
      data: {
        reply,
        detectedMood: mood,
        stressLevel: reflection.stressLevel,
        provider: usedStaticFallback ? 'Static Fallback' : meta?.providerName,
        providerType: usedStaticFallback ? 'fallback' : meta?.providerType,
        model: usedStaticFallback ? null : meta?.modelUsed,
        executionSource: usedStaticFallback ? 'fallback' : meta?.executionSource,
        fallbackUsed: usedStaticFallback || Boolean(meta?.fallbackUsed),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.post('/end-session', protect, async (req, res) => {
  try {
    const { messages = [] } = req.body;
    const generated = generateReflection(messages);

    const reflection = await Reflection.create({
      userId: req.userId,
      ...generated,
    });

    await MoodEntry.create({
      userId: req.userId,
      mood: generated.mood,
      stressLevel: generated.stressLevel,
      source: 'chat',
    });

    const user = await User.findById(req.userId);
    if (user) {
      user.currentMood = ['happy', 'calm', 'focused'].includes(generated.mood)
        ? generated.mood
        : generated.mood === 'stressed'
        ? 'stressed'
        : generated.mood === 'anxious'
        ? 'anxious'
        : generated.mood === 'sad'
        ? 'sad'
        : 'calm';
      await user.save();
    }

    res.json({
      success: true,
      data: { reflection },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
