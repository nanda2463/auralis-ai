import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import StudyResource from '../models/StudyResource.js';
import StudySession from '../models/StudySession.js';
import { protect } from '../middleware/auth.js';
import { extractTextFromFile, resolveFileType } from '../services/fileExtractService.js';
import {
  askFromResources,
  generateNotesFromResources,
  generateQuizFromResources,
  generateRevisionPlan,
} from '../services/studyResourceService.js';
import { scoreQuiz } from '../services/studyAiService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, '../uploads/study-resources');

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const ALLOWED_EXT = ['.pdf', '.txt', '.docx', '.ppt', '.pptx'];

const storage = multer.diskStorage({
  destination: uploadDir,
  filename: (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    cb(null, `u${req.userId}-${Date.now()}-${safe}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      return cb(new Error('Only PDF, TXT, DOCX, PPT, and PPTX files are allowed.'));
    }
    cb(null, true);
  },
});

const router = express.Router();

const toPublicResource = (r) => ({
  id: r._id ?? r.id,
  originalName: r.originalName,
  fileType: r.fileType,
  mimeType: r.mimeType,
  fileSize: r.fileSize,
  textLength: (r.extractedText || '').length,
  preview: (r.extractedText || '').slice(0, 200),
  createdAt: r.createdAt,
});

const sendStudyResourceError = (res, error) => {
  const msg = error?.message || 'Study resource AI request failed.';
  if (msg.includes('Daily AI usage limit reached')) {
    return res.status(429).json({ success: false, message: msg });
  }
  if (msg.includes('Cloud AI is paused for private documents')) {
    return res.status(403).json({ success: false, message: msg });
  }
  return res.status(500).json({ success: false, message: msg });
};

router.post('/upload', protect, upload.single('file'), async (req, res) => {
  let filePath = null;
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No file uploaded.' });
    }

    filePath = req.file.path;
    const fileType = resolveFileType(req.file.originalname, req.file.mimetype);
    if (!fileType) {
      return res.status(400).json({ success: false, message: 'Unsupported file type.' });
    }

    const extractedText = await extractTextFromFile(filePath, fileType);
    if (!extractedText || extractedText.length < 20) {
      return res.status(400).json({
        success: false,
        message: 'Could not extract enough text from this file. Try another document.',
      });
    }

    const resource = await StudyResource.create({
      userId: req.userId,
      originalName: req.file.originalname,
      fileName: req.file.filename,
      mimeType: req.file.mimetype,
      fileType,
      fileSize: req.file.size,
      storagePath: filePath,
      extractedText,
    });

    res.status(201).json({
      success: true,
      message: 'Resource uploaded and processed.',
      data: { resource: toPublicResource(resource) },
    });
  } catch (error) {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/', protect, async (req, res) => {
  try {
    const resources = await StudyResource.find({ userId: req.userId })
      .sort({ createdAt: -1 })
      .limit(50);
    res.json({
      success: true,
      data: { resources: resources.map(toPublicResource) },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/:id', protect, async (req, res) => {
  try {
    const resource = await StudyResource.findOne({ _id: req.params.id, userId: req.userId });
    if (!resource) {
      return res.status(404).json({ success: false, message: 'Resource not found.' });
    }

    if (resource.storagePath && fs.existsSync(resource.storagePath)) {
      fs.unlinkSync(resource.storagePath);
    }

    await StudyResource.destroy({ _id: req.params.id, userId: req.userId });
    res.json({ success: true, message: 'Resource deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/ask', protect, async (req, res) => {
  try {
    const { question, resourceIds } = req.body;
    if (!question?.trim()) {
      return res.status(400).json({ success: false, message: 'Question is required.' });
    }

    const result = await askFromResources(req.userId, question.trim(), resourceIds);
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'notes',
      topic: 'Ask from my notes',
      content: { source: 'resources', type: 'ask', ...result },
    });

    res.json({ success: true, data: { ...result, sessionId: session._id } });
  } catch (error) {
    return sendStudyResourceError(res, error);
  }
});

router.post('/notes', protect, async (req, res) => {
  try {
    const { resourceIds, topic } = req.body;
    const result = await generateNotesFromResources(req.userId, resourceIds, topic);
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'notes',
      topic: topic?.trim() || 'Notes from resources',
      content: { source: 'resources', ...result },
    });

    res.json({ success: true, data: { result, sessionId: session._id } });
  } catch (error) {
    return sendStudyResourceError(res, error);
  }
});

router.post('/quiz', protect, async (req, res) => {
  try {
    const { resourceIds, count } = req.body;
    const quiz = await generateQuizFromResources(req.userId, resourceIds, count);
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'quiz',
      topic: quiz.topic,
      content: { source: 'resources', quiz, submitted: false },
    });

    res.json({ success: true, data: { quiz, sessionId: session._id } });
  } catch (error) {
    return sendStudyResourceError(res, error);
  }
});

router.post('/quiz/submit', protect, async (req, res) => {
  try {
    const { sessionId, answers } = req.body;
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
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/revision', protect, async (req, res) => {
  try {
    const { resourceIds } = req.body;
    const result = await generateRevisionPlan(req.userId, resourceIds);
    const session = await StudySession.create({
      userId: req.userId,
      mode: 'planner',
      topic: 'Revision plan',
      content: { source: 'resources', type: 'revision', ...result },
    });

    res.json({ success: true, data: { result, sessionId: session._id } });
  } catch (error) {
    return sendStudyResourceError(res, error);
  }
});

export default router;
