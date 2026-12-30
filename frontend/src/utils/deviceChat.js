export const MAX_DEVICE_CHARS = 3200;

export function deviceMessages(messages) {
  const last = messages.at(-1);
  if (last?.role !== 'user' || !last.content?.trim()) throw new Error('Enter a question.');
  if (last.content.length > MAX_DEVICE_CHARS) {
    throw new Error('On-device chat accepts up to 3,200 characters including attachments. Send a shorter excerpt.');
  }
  const turns = [last];
  let remaining = MAX_DEVICE_CHARS - last.content.length;
  for (let i = messages.length - 3; i >= 0; i -= 2) {
    const question = messages[i];
    const answer = messages[i + 1];
    if (question.role !== 'user' || answer.role !== 'assistant' || !answer.content) break;
    remaining -= question.content.length + answer.content.length;
    if (remaining < 0) break;
    turns.unshift(question, answer);
  }
  return [
    { role: 'system', content: 'You are Auralis, a study assistant. Answer briefly and clearly. If unsure, say so.' },
    ...turns.map(({ role, content }) => ({ role, content })),
  ];
}

export function deviceReply(output) {
  const reply = output?.[0]?.generated_text?.at(-1);
  if (reply?.role !== 'assistant' || typeof reply.content !== 'string' || !reply.content.trim()) {
    throw new Error('No local answer');
  }
  return reply.content.trim();
}
