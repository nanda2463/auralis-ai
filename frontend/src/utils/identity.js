const credit = 'Auralis AI was developed by Chenchu Purna Nanda Sai Harsha Boga (@nanda2463).';

export const identity = 'You are Auralis AI. ' + credit +
  ' Distinguish the app from its underlying models. Meta developed Llama, not Auralis. Never guess the active model.';

// Only answer standalone product questions here. Model, document and mixed questions need context.
export function creatorAnswer(history) {
  const last = history.at(-1);
  if (last?.role !== 'user') return null;
  const question = last.content.toLowerCase().replace(/[?!.,'’]/g, '').trim().replace(/\s+/g, ' ');
  const direct = /^(?:hey |bro )?(?:auralis )?(?:who (?:developed|devloped|created|made|built|designed|coded) (?:you|u|auralis(?: ai)?)|who(?: is|s) (?:your|ur|auralis(?: ai)?s?) (?:creator|developer|founder))(?: auralis)?$/;
  const meta = /^did meta (?:develop|create|make|build) (?:you|u|auralis(?: ai)?)$/;
  if (meta.test(question)) return { reply: credit + ' Meta developed Llama, one of the models Auralis uses.' };
  return direct.test(question) ? { reply: credit } : null;
}
