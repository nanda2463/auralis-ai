// The scheduler owns the clock. The tutor writes the subject-specific exercise.
export function studyTask(messages) {
  const text = messages.at(-1).content.trim();
  if (text.length > 400 || text.includes('[Attached File:')) return null;
  const previous = messages.at(-2);
  if (previous?.role === 'assistant' && /\bhint\b/i.test(text) && !/\b(no|without|don't|not)\b/i.test(text)) {
    const question = previous.content.split('\n').reverse().find(line => line.trim().endsWith('?'));
    if (question && /^(?:please |can you |could you )?(?:give me |show me |i need )?(?:a |one |another )?hint\b/i.test(text)) {
      return {
        prompt: 'Name one related concept to review before attempting this exercise. Output only a keyword or a short noun phrase, without explanation.\nExercise: ' + question + '\nKeyword:',
        prefix: '**Hint**\n\n',
        limit: 15,
        hint: true,
      };
    }
  }
  const time = [...text.matchAll(/\b(\d{1,3})[ -]*(?:minutes?|mins?)\b/gi)];
  if (time.length !== 1 || !/\b(plan|schedule|revise|revision)\b/i.test(text)
    || !/\b(one|a|1)\s+(?:practice )?question\b/i.test(text)
    || /\b(no|without|days?|weeks?|answers?|solutions?|breaks?)\b/i.test(text)) return null;
  const total = Number(time[0][1]);
  if (total < 5 || total > 240) return null;
  const t = Math.round(total / 5);
  return {
    prefix: '**' + total + '-minute revision plan**\n\n' +
      '1. **0–' + t + ' min · Recall** — Close your notes. List three key ideas and mark the one you’re least sure about.\n' +
      '2. **' + t + '–' + (total-t) + ' min · Practice** — Answer the question below from memory. Explain each step with an example or sketch.\n' +
      '3. **' + (total-t) + '–' + total + ' min · Check** — Compare your answer with your notes. Correct one gap and try again without looking.\n\n**Practice question**\n\n',
    prompt: 'Write just one specific practice question about the subject in this student request. No timetable, introduction or answer.\nRequest: ' + text + '\nQuestion:',
    limit: 85,
  };
}

export function formatExercise(task, output) {
  const clean = output.trim().replace(/^[*#\s]*(?:(?:practice )?question(?: 1)?|keyword|hint|clue)\s*[:.][*\s]*/i, '');
  if (task.hint) {
    const cue = clean.split(/[\n.:?!,]/)[0].replaceAll('*', '').trim();
    if (!cue || cue.split(/\s+/).length > 4 || /\b(is|are|was|does|to|the|what|how)\b/i.test(cue)) {
      return task.prefix + 'Underline the key term in the question. What do you remember about it? Try a sketch before writing your answer.';
    }
    return task.prefix + 'Think about **' + cue + '**. How does that connect to the question?';
  }
  return task.prefix + (clean.includes('?') ? clean.slice(0, clean.indexOf('?') + 1) : clean);
}
