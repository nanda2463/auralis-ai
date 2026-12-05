import { generateText, generateJson } from './llmService.js';

const SUBJECT_PATTERNS = [
  { id: 'mathematics', label: 'Mathematics', words: ['equation', 'integral', 'derivative', 'algebra', 'calculus', 'matrix', 'theorem', 'proof', 'geometry', 'probability'] },
  { id: 'programming', label: 'Programming', words: ['code', 'function', 'variable', 'loop', 'array', 'python', 'javascript', 'java', 'api', 'debug', 'algorithm', 'recursion', 'class', 'object'] },
  { id: 'science', label: 'Science', words: ['atom', 'molecule', 'cell', 'photosynthesis', 'gravity', 'evolution', 'chemical', 'reaction', 'biology', 'physics', 'experiment'] },
  { id: 'engineering', label: 'Engineering', words: ['circuit', 'voltage', 'stress', 'strain', 'thermodynamic', 'mechanical', 'structural', 'signal', 'control system', 'cad', 'load', 'torque'] },
];

export const detectSubject = (text) => {
  const lower = (text || '').toLowerCase();
  let best = { id: 'general', label: 'General Academics', score: 0 };
  for (const subject of SUBJECT_PATTERNS) {
    const score = subject.words.filter((w) => lower.includes(w)).length;
    if (score > best.score) best = { id: subject.id, label: subject.label, score };
  }
  return best.id === 'general' ? best : { id: best.id, label: best.label, score: best.score };
};

export const solveDoubt = async (question, options = {}) => {
  const subject = detectSubject(question);
  const q = question.trim();

  try {
    const systemPrompt = `You are an expert tutor in ${subject.label}.
Provide a clear, detailed, and structured explanation for the student's question.
Return JSON format:
{
  "explanation": "concise conceptual explanation",
  "steps": ["step 1", "step 2", "step 3", "step 4"],
  "tips": ["tip 1", "tip 2"]
}`;

    const llmResult = await generateJson(systemPrompt, `Question: ${q}`, {
      userId: options.userId || null,
      taskKey: 'studyAssistant',
    });
    if (llmResult && llmResult.explanation) {
      return {
        subject: subject.label,
        subjectId: subject.id,
        explanation: llmResult.explanation,
        steps: Array.isArray(llmResult.steps) ? llmResult.steps : [],
        tips: Array.isArray(llmResult.tips) ? llmResult.tips : ['Review fundamental principles.'],
      };
    }
  } catch (err) {
    console.warn('Local LLM doubt solver fallback:', err.message);
  }

  // Fallback heuristic response
  const intro = `Here is a clear explanation for your ${subject.label} question:`;
  const steps = [
    'Identify what the question is asking (definitions, calculation, or concept application).',
    'List the known information and what you need to find.',
    'Apply the relevant formula, principle, or logic step by step.',
    'Verify your answer with units, edge cases, or a quick sanity check.',
  ];

  let explanation = `${intro}\n\n**Question:** ${q}\n\n`;
  if (subject.id === 'mathematics') {
    explanation += 'Break the problem into smaller parts and solve algebraically.';
  } else if (subject.id === 'programming') {
    explanation += 'Clarify inputs and outputs, then trace execution step by step.';
  } else {
    explanation += 'Review core concepts and apply relevant theoretical rules.';
  }

  return {
    subject: subject.label,
    subjectId: subject.id,
    explanation,
    steps,
    tips: [
      'Rephrase the question in your own words to confirm understanding.',
      'Teach the concept to someone else to solidify retention.',
    ],
  };
};

export const generateNotes = async (input, topic = '', options = {}) => {
  const text = (input || '').trim();

  try {
    const systemPrompt = `You are an expert study assistant.
Create comprehensive, clear study notes from the provided text.
Return JSON format:
{
  "summary": "1-3 sentence summary",
  "keyPoints": ["bullet point 1", "bullet point 2", "bullet point 3", "bullet point 4"],
  "reviewTip": "practical active recall advice"
}`;

    const llmResult = await generateJson(
      systemPrompt,
      `Topic: ${topic}\nContent: ${text.slice(0, 5000)}`,
      {
        userId: options.userId || null,
        taskKey: 'studyAssistant',
      }
    );

    if (llmResult && llmResult.summary) {
      return {
        summary: llmResult.summary,
        keyPoints: Array.isArray(llmResult.keyPoints) ? llmResult.keyPoints : [],
        wordCount: text.split(/\s+/).filter(Boolean).length,
        reviewTip: llmResult.reviewTip || 'Review within 24 hours using spaced repetition.',
      };
    }
  } catch (err) {
    console.warn('Local LLM notes generator fallback:', err.message);
  }

  // Fallback heuristic
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const words = text.split(/\s+/).filter(Boolean);
  const keyPoints = sentences.length
    ? sentences.slice(0, Math.min(6, sentences.length)).map((s) => s.slice(0, 120))
    : ['Review core definitions', 'Practice related problems', 'Summarize in your own words'];

  const summary =
    sentences.length >= 2
      ? `${sentences[0]}. ${sentences[1]}.`
      : text.slice(0, 200) || 'Study material captured for review.';

  return {
    summary,
    keyPoints,
    wordCount: words.length,
    reviewTip: 'Re-read key points after 24 hours for spaced repetition.',
  };
};

export const generateQuiz = async (topic, count = 5, options = {}) => {
  const subject = detectSubject(topic);
  const n = Math.min(Math.max(Number(count) || 5, 2), 10);

  try {
    const systemPrompt = `You are a teacher designing a short quiz for students on "${topic}".
Generate ${n} multiple-choice questions.
Return JSON format:
{
  "questions": [
    {
      "id": "q1",
      "type": "mcq",
      "question": "Question text?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "correctIndex": 0
    }
  ]
}`;

    const llmResult = await generateJson(systemPrompt, `Topic: ${topic}, Number of questions: ${n}`, {
      userId: options.userId || null,
      taskKey: 'studyAssistant',
    });
    if (llmResult && Array.isArray(llmResult.questions) && llmResult.questions.length > 0) {
      return {
        topic,
        subject: subject.label,
        questions: llmResult.questions,
        totalQuestions: llmResult.questions.length,
      };
    }
  } catch (err) {
    console.warn('Local LLM quiz generator fallback:', err.message);
  }

  // Fallback quiz template
  const defaultQuestions = [
    {
      id: 'q1',
      type: 'mcq',
      question: `What is the core concept behind ${topic}?`,
      options: ['Fundamental definition', 'Secondary application', 'Unrelated technique', 'Deprecation rule'],
      correctIndex: 0,
    },
    {
      id: 'q2',
      type: 'mcq',
      question: `Why is active recall important when studying ${topic}?`,
      options: ['Reduces sleep need', 'Strengthens neural retrieval pathways', 'Avoids tests', 'Skips practice'],
      correctIndex: 1,
    },
  ];

  return {
    topic,
    subject: subject.label,
    questions: defaultQuestions,
    totalQuestions: defaultQuestions.length,
  };
};

export const scoreQuiz = (questions, answers) => {
  let correct = 0;
  const results = questions.map((q) => {
    const userAnswer = answers[q.id];
    let isCorrect = false;

    if (q.type === 'mcq') {
      isCorrect = Number(userAnswer) === Number(q.correctIndex);
    } else {
      isCorrect = Boolean(userAnswer && String(userAnswer).trim().length >= 10);
    }

    if (isCorrect) correct++;
    return {
      id: q.id,
      question: q.question,
      userAnswer,
      correctIndex: q.correctIndex,
      isCorrect,
    };
  });

  const total = questions.length || 1;
  const scorePercent = Math.round((correct / total) * 100);

  return {
    total,
    correct,
    scorePercent,
    results,
  };
};

export const generateStudyPlan = (topic, days = 7) => {
  const d = Math.min(Math.max(Number(days) || 7, 3), 30);
  const plan = [];

  for (let i = 1; i <= d; i++) {
    let focus = 'Foundation & Concepts';
    let tasks = ['Read introductory chapter', 'Write down unfamiliar terminology'];

    if (i > 1 && i <= Math.ceil(d * 0.4)) {
      focus = 'Core Principles & Examples';
      tasks = ['Work through 3 sample exercises', 'Create 5 flashcards'];
    } else if (i <= Math.ceil(d * 0.7)) {
      focus = 'Problem Solving & Deep Practice';
      tasks = ['Solve intermediate problems without looking at solutions', 'Identify weak spots'];
    } else if (i < d) {
      focus = 'Timed Review & Synthesis';
      tasks = ['Take a practice quiz under timed conditions', 'Review errors'];
    } else {
      focus = 'Final Mastery & Quick Recall';
      tasks = ['Feynman technique: explain core concepts from memory', 'Rest before assessment'];
    }

    plan.push({
      day: i,
      label: `Day ${i}`,
      focus: `${topic}: ${focus}`,
      tasks,
    });
  }

  return {
    topic,
    days: d,
    plan,
  };
};

export default {
  detectSubject,
  solveDoubt,
  generateNotes,
  generateQuiz,
  scoreQuiz,
  generateStudyPlan,
};
