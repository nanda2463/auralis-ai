import express from 'express';
import { protect } from '../middleware/auth.js';
import StudyPlan from '../models/StudyPlan.js';

const router = express.Router();

/**
 * @route   GET /api/study-plans
 * @desc    List authenticated user's study plans
 * @access  Private
 */
router.get('/', protect, async (req, res) => {
  try {
    const plans = await StudyPlan.find({ userId: req.userId }).sort({ scheduledDate: 1, createdAt: -1 });
    res.json({ success: true, data: { plans } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   POST /api/study-plans
 * @desc    Create a study plan item
 * @access  Private
 */
router.post('/', protect, async (req, res) => {
  try {
    const {
      title,
      subject = 'General',
      scheduledDate,
      durationMinutes = 45,
      priority = 'medium',
      notes = '',
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Title is required.' });
    }

    const plan = await StudyPlan.create({
      userId: req.userId,
      title: String(title).trim().slice(0, 200),
      subject: String(subject || 'General').trim().slice(0, 120),
      scheduledDate: scheduledDate || new Date().toISOString().slice(0, 10),
      durationMinutes: Math.min(Math.max(Number(durationMinutes) || 45, 5), 480),
      priority: ['low', 'medium', 'high'].includes(priority) ? priority : 'medium',
      status: 'planned',
      notes: String(notes || '').trim(),
    });

    res.status(201).json({ success: true, data: { plan } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   PUT /api/study-plans/:id
 * @desc    Update user's study plan item
 * @access  Private
 */
router.put('/:id', protect, async (req, res) => {
  try {
    const plan = await StudyPlan.findOne({ id: req.params.id, userId: req.userId });
    if (!plan) {
      return res.status(404).json({ success: false, message: 'Study plan not found.' });
    }

    const { title, subject, scheduledDate, durationMinutes, priority, status, notes } = req.body;
    if (title !== undefined) plan.title = String(title).trim().slice(0, 200);
    if (subject !== undefined) plan.subject = String(subject).trim().slice(0, 120);
    if (scheduledDate !== undefined) plan.scheduledDate = String(scheduledDate).slice(0, 32);
    if (durationMinutes !== undefined) {
      plan.durationMinutes = Math.min(Math.max(Number(durationMinutes) || 45, 5), 480);
    }
    if (priority && ['low', 'medium', 'high'].includes(priority)) plan.priority = priority;
    if (status && ['planned', 'in_progress', 'completed'].includes(status)) plan.status = status;
    if (notes !== undefined) plan.notes = String(notes).trim();

    await plan.save();
    res.json({ success: true, data: { plan } });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

/**
 * @route   DELETE /api/study-plans/:id
 * @desc    Delete user's study plan item
 * @access  Private
 */
router.delete('/:id', protect, async (req, res) => {
  try {
    const deleted = await StudyPlan.destroy({ id: req.params.id, userId: req.userId });
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'Study plan not found.' });
    }
    res.json({ success: true, message: 'Study plan deleted.' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Unable to complete this request. Please try again.' });
  }
});

export default router;
