import express from 'express';
import StudySession from '../models/StudySession.js';
import { protect } from '../middleware/auth.js';
import studyResourcesRouter from './studyResources.js';
import {
  solveDoubt,
  generateNotes,
  generateQuiz,
  scoreQuiz,
  generateStudyPlan,
} from '../services/studyAiService.js';

const router = express.Router();

router.use('/resources', studyResourcesRouter);

router.post('/doubt', protect, async (req, res) => {
  try {
    const { question } = req.body;
    if (!question?.trim()) {
      return res.status(400).json({ success: false, message: 'Please enter a question.' });
    }

    const result = await solveDoubt(question, { userId: req.userId });
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'doubt_solver',
      topic: result.subject,
      content: { question: question.trim(), ...result },
    });

    res.json({ success: true, data: { result, sessionId: session._id } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.post('/notes', protect, async (req, res) => {
  try {
    const { input, topic } = req.body;
    if (!input?.trim()) {
      return res.status(400).json({ success: false, message: 'Please provide study material or a topic.' });
    }

    const result = await generateNotes(input, topic, { userId: req.userId });
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'notes',
      topic: topic?.trim() || 'Study notes',
      content: { input: input.trim(), ...result },
    });

    res.json({ success: true, data: { result, sessionId: session._id } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.post('/quiz/generate', protect, async (req, res) => {
  try {
    const { topic, count } = req.body;
    if (!topic?.trim()) {
      return res.status(400).json({ success: false, message: 'Please enter a topic.' });
    }

    const quiz = await generateQuiz(topic, Math.min(Number(count) || 5, 10), { userId: req.userId });
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'quiz',
      topic: topic.trim(),
      content: { quiz, submitted: false },
    });

    res.json({ success: true, data: { quiz, sessionId: session._id } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.post('/quiz/submit', protect, async (req, res) => {
  try {
    const { sessionId, answers } = req.body;
    if (!sessionId || !answers) {
      return res.status(400).json({ success: false, message: 'sessionId and answers are required.' });
    }

    const session = await StudySession.findOne({ _id: sessionId, userId: req.userId });
    if (!session) {
      return res.status(404).json({ success: false, message: 'Quiz session not found.' });
    }

    const quiz = session.content?.quiz;
    if (!quiz?.questions) {
      return res.status(400).json({ success: false, message: 'Invalid quiz session.' });
    }

    const graded = scoreQuiz(quiz.questions, answers);
    session.content = { ...session.content, submitted: true, answers, graded };
    await session.save();

    res.json({ success: true, data: { graded } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.post('/planner', protect, async (req, res) => {
  try {
    const { examDate, subjects, hoursPerDay } = req.body;
    if (!examDate || !subjects) {
      return res.status(400).json({ success: false, message: 'examDate and subjects are required.' });
    }

    const plan = generateStudyPlan({ examDate, subjects, hoursPerDay });
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'planner',
      topic: `Exam: ${plan.examDate}`,
      content: plan,
    });

    res.json({ success: true, data: { plan, sessionId: session._id } });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.post('/focus/start', protect, async (req, res) => {
  try {
    const { topic, duration } = req.body;
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'study_focus',
      topic: topic?.trim() || 'Study focus',
      content: {
        duration: duration || 25 * 60,
        completed: false,
        startedAt: new Date().toISOString(),
      },
    });

    res.status(201).json({ success: true, data: { session } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.put('/focus/complete', protect, async (req, res) => {
  try {
    const { sessionId, actualDuration } = req.body;
    const session = await StudySession.findOne({ _id: sessionId, userId: req.userId });
    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found.' });
    }

    session.content = {
      ...session.content,
      completed: true,
      actualDuration: actualDuration ?? session.content.duration,
      endedAt: new Date().toISOString(),
    };
    await session.save();

    res.json({ success: true, data: { session } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

router.get('/history', protect, async (req, res) => {
  try {
    const limit = parseInt(req.query.limit, 10) || 20;
    const filter = { userId: req.userId };
    if (req.query.mode) filter.mode = req.query.mode;

    const sessions = await StudySession.find(filter).sort({ createdAt: -1 }).limit(limit);
    res.json({ success: true, data: { sessions } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
