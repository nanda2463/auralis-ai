import express from 'express';
import { protect } from '../middleware/auth.js';
import { chatWithLlm } from '../services/llmService.js';
import { StudyChatMessage as StudyChatMessageModel } from '../src/db/schema.js';

const router = express.Router();

const buildChatPrompt = () => {
  return `You are MindMirror Study AI, an expert academic tutor and focus assistant.
Rules:
- Answer like an empathetic, clear teacher. Break complex questions down step-by-step.
- If the user asks for solutions, explain the underlying concept and show each reasoning step clearly.
- If the user asks for a study strategy or plan, provide actionable, realistic blocks (Pomodoro, active recall).
- If the user asks for definitions or flashcards, format them with clarity.
- Maintain an encouraging and focused tone.`;
};

router.post('/message', protect, async (req, res) => {
  try {
    const { message, history = [], sessionId = null } = req.body || {};

    if (!message || !String(message).trim()) {
      return res.status(400).json({ success: false, message: 'Message is required' });
    }

    const userMsgText = String(message).trim();

    const chatHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
      : [];

    // Persist user message
    const createdSessionId = sessionId || `s_${req.userId}`;
    await StudyChatMessageModel.create({
      userId: req.userId,
      sessionId: createdSessionId,
      role: 'user',
      content: userMsgText,
    });

    const messagesForLlm = [
      ...chatHistory.map((h) => ({
        role: h.role,
        content: h.content,
      })),
      { role: 'user', content: userMsgText },
    ];

    const systemInstruction = buildChatPrompt();
    const result = await chatWithLlm(messagesForLlm, systemInstruction, {
      userId: req.userId,
      taskKey: 'studyAssistant',
      returnMeta: true,
    });
    if (result.executionSource === 'none') {
      return res.status(503).json({
        success: false,
        message: result.error || 'Configured AI provider is unreachable.',
      });
    }
    const reply = result.content;

    // Persist assistant message
    await StudyChatMessageModel.create({
      userId: req.userId,
      sessionId: createdSessionId,
      role: 'assistant',
      content: reply,
    });

    res.json({
      success: true,
      data: {
        reply,
        sessionId: createdSessionId,
        provider: result.providerName,
        providerType: result.providerType,
        model: result.modelUsed,
        executionSource: result.executionSource,
        fallbackUsed: result.fallbackUsed,
      },
    });
  } catch (error) {
    console.error('Study chat error:', error);
    res.status(500).json({
      success: false,
      message: error.message || 'Error processing study chat message',
    });
  }
});

router.get('/history', protect, async (req, res) => {
  try {
    const sessionId = req.query.sessionId || `s_${req.userId}`;
    const messages = await StudyChatMessageModel.findAll({
      where: {
        userId: req.userId,
        sessionId,
      },
      order: [['createdAt', 'ASC']],
      limit: 50,
    });

    res.json({
      success: true,
      data: {
        messages: messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          createdAt: m.createdAt,
        })),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;
