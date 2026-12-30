// A transparent local scheduling tool for general UPSC revision requests.
// Leave subject-specific questions, materials and custom constraints to the model.
const sessions = [
  ['Polity', 'Compare Fundamental Rights and Directive Principles. Which can you enforce in court?'],
  ['Modern history', 'Compare the causes and methods of the Non-Cooperation and Civil Disobedience movements.'],
  ['Geography', 'Draw the summer monsoon winds on a blank map. Why does the leeward side of the Western Ghats receive less rain?'],
  ['Economy', 'Trace how a rise in the repo rate could affect loans, spending and inflation.'],
  ['Environment', 'Draw a food web and predict what happens if a top predator disappears.'],
  ['Current affairs', 'Choose one policy from this week. Identify its objective, beneficiaries and one implementation challenge.'],
  ['Mixed review', 'Redo five missed questions without notes. Explain why each wrong option fails.'],
];

export function revisionPlan(messages) {
  const current = messages.at(-1);
  if (current?.role !== 'user') return null;
  const start = /^(?:yes[,! ]+)?(?:start|begin|go ahead|let.s start)(?: now)?[.! ]*$/i.test(current.content.trim());
  const request = start ? messages.at(-3) : current;
  if (request?.role !== 'user') return null;
  const text = request.content.toLowerCase().trim();
  if (!/\bupsc\b/.test(text) || !/\b(revision|revise|study|preparation)\b/.test(text)
    || !/\b(plan|schedule|timetable|revise)\b/.test(text)) return null;
  const duration = text.match(/\b(\d{1,3})\s*(minutes?|mins?|hours?|hrs?)\b/g) || [];
  if (duration.length > 1) return null;
  const rest = duration.length ? text.replace(duration[0], '') : text;
  if (rest.replace(/\b(help|me|my|a|an|the|to|for|please|can|you|make|give|create|build|upsc|cse|revision|revise|study|preparation|plan|schedule|timetable|daily|per|day|in|i|have|minutes|of|with|every|and|available)\b/g, '').replace(/[ ,.?!-]/g, '')) return null;
  const minutes = duration.length ? parseInt(duration[0], 10) * (/h/.test(duration[0]) ? 60 : 1) : 60;
  if (minutes < 10 || minutes > 240) return null;
  const recall = Math.round(minutes / 4);
  const practice = Math.round(minutes / 3);
  const check = minutes - recall - practice;
  const intro = '**Auralis revision planner · UPSC**\n\n';
  if (start) return intro + '**Day 1 · Polity**\n\nSet a ' + recall + '-minute timer. Close your notes and draw two columns, Fundamental Rights and Directive Principles. Fill in one example, the relevant part of the Constitution and whether a court can enforce each.\n\n**First question:** A state has not implemented a Directive Principle. Can a citizen ask a court to enforce that principle alone? Give your reasoning in two sentences.';
  const days = sessions.map(([topic, task], i) => (i + 1) + '. **' + topic + '** — ' + task);
  return intro + 'Try this seven-day cycle with ' + minutes + ' minutes a day' + (duration.length ? '.' : ' as a starting point.') +
    '\n\nSpend ' + recall + ' minutes recalling the topic without notes, ' + practice + ' minutes on the task below and past questions, then ' + check + ' minutes checking answers and recording mistakes. Revisit yesterday’s mistakes first.\n\n' +
    days.join('\n') + '\n\nSay “start now” for the first exercise.';
}
