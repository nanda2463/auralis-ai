import { Op } from 'sequelize';
import { StudyResourceRecord } from '../src/db/schema.js';
import { generateText, generateJson } from './llmService.js';

const MAX_CONTEXT_CHARS = 90000;

export const buildResourceContext = async (userId, resourceIds = null) => {
  const where = { userId };
  if (resourceIds?.length) {
    where.id = { [Op.in]: resourceIds.map((id) => Number(id)) };
  }

  const resources = await StudyResourceRecord.findAll({
    where,
    order: [['createdAt', 'DESC']],
    attributes: ['id', 'originalName', 'fileType', 'extractedText'],
  });

  if (!resources.length) {
    throw new Error('No study resources found. Upload PDF, PPT, DOCX, or TXT files first.');
  }

  let context = '';
  const used = [];

  for (const r of resources) {
    const header = `\n\n--- RESOURCE: ${r.originalName} (${r.fileType}, id: ${r.id}) ---\n`;
    const body = (r.extractedText || '').slice(0, MAX_CONTEXT_CHARS - context.length - header.length);
    if (context.length + header.length + body.length > MAX_CONTEXT_CHARS) break;
    context += header + body;
    used.push({ id: r.id, originalName: r.originalName, fileType: r.fileType });
  }

  if (!context.trim()) {
    throw new Error('Uploaded files contain no extractable text.');
  }

  return { context: context.trim(), resources: used };
};

const RESOURCE_SYSTEM = `You are MindMirror AI Study Assistant powered by Google Gemini.
You help students with academic subjects: mathematics, science, engineering, and programming.
CRITICAL: Answer using the UPLOADED STUDY MATERIALS provided below as your primary source.
If the materials do not contain enough information, say so briefly, then add limited general knowledge clearly labeled as "General supplement:".
Never invent facts that contradict the uploaded content.`;

export const askFromResources = async (userId, question, resourceIds) => {
  const { context, resources } = await buildResourceContext(userId, resourceIds);

  const answer = await generateText(
    RESOURCE_SYSTEM,
    `UPLOADED MATERIALS:\n${context}\n\nSTUDENT QUESTION:\n${question}\n\nProvide a clear, structured answer with steps or bullet points where helpful. Cite which resource(s) you used by filename.`,
    { userId, taskKey: 'documentAnalysis', requiresDocument: true, throwOnError: true }
  );

  return { answer, resourcesUsed: resources, question };
};

export const generateNotesFromResources = async (userId, resourceIds, topic) => {
  const { context, resources } = await buildResourceContext(userId, resourceIds);

  const result = await generateJson(
    RESOURCE_SYSTEM,
    `UPLOADED MATERIALS:\n${context}\n\nCreate study notes${topic ? ` for topic: ${topic}` : ''}.
Return JSON: { "summary": string, "keyPoints": string[], "definitions": { "term": string, "meaning": string }[], "reviewTip": string }`,
    { userId, taskKey: 'documentAnalysis', requiresDocument: true, throwOnError: true }
  );

  return {
    summary: result.summary || '',
    keyPoints: result.keyPoints || [],
    definitions: result.definitions || [],
    reviewTip: result.reviewTip || 'Review these notes within 24 hours.',
    resourcesUsed: resources,
  };
};

export const generateQuizFromResources = async (userId, resourceIds, count = 5) => {
  const { context, resources } = await buildResourceContext(userId, resourceIds);
  const n = Math.min(Math.max(Number(count) || 5, 3), 15);

  const result = await generateJson(
    RESOURCE_SYSTEM,
    `UPLOADED MATERIALS:\n${context}\n\nGenerate ${n} MCQ questions and 1 short-answer question based ONLY on this material.
Return JSON: {
  "topic": string,
  "questions": [
    { "id": "q1", "type": "mcq", "question": string, "options": string[4], "correctIndex": 0-3 },
    { "id": "qN", "type": "short", "question": string, "sampleAnswer": string }
  ]
}`,
    { userId, taskKey: 'documentAnalysis', requiresDocument: true, throwOnError: true }
  );

  return {
    topic: result.topic || 'From your materials',
    subject: 'From uploaded resources',
    questions: result.questions || [],
    totalQuestions: result.questions?.length || 0,
    resourcesUsed: resources,
  };
};

export const generateRevisionPlan = async (userId, resourceIds) => {
  const { context, resources } = await buildResourceContext(userId, resourceIds);

  const result = await generateJson(
    RESOURCE_SYSTEM,
    `UPLOADED MATERIALS:\n${context}\n\nAnalyze these materials and create a revision plan.
Return JSON: {
  "importantTopics": { "topic": string, "importance": "high"|"medium"|"low", "reason": string }[],
  "frequentConcepts": string[],
  "revisionPlan": { "day": number, "label": string, "focus": string, "tasks": string[] }[],
  "examTips": string[]
}`,
    { userId, taskKey: 'documentAnalysis', requiresDocument: true, throwOnError: true }
  );

  return {
    importantTopics: result.importantTopics || [],
    frequentConcepts: result.frequentConcepts || [],
    revisionPlan: result.revisionPlan || [],
    examTips: result.examTips || [],
    resourcesUsed: resources,
  };
};
