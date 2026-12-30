// Dated source summaries. These are references, never scripted responses.
export const sources = [
  {
    title: 'APPSC Group 2 · Andhra Pradesh Public Service Commission · 2023 syllabus (PDF mirror)',
    url: 'https://compass.rauias.com/wp-content/uploads/2023/12/Notfn_-Group-II_2023-with-Syllabus_112023_07122023.pdf#page=5',
    text: '2023 screening areas: Indian history, geography, Indian society, current affairs and mental ability. Mains I: Andhra Pradesh social history and Indian Constitution. Mains II: Indian and AP economy, science and technology. This notice cannot establish current dates or eligibility.',
  },
];

export function references(question) {
  const words = s => s.toLowerCase().replace(/\bii\b/g, '2').match(/[a-z0-9]+/g) || [];
  const terms = new Set(words(question));
  return sources.filter(source => {
    const keys = words(source.title.split(' · ')[0]);
    return keys.every(key => terms.has(key));
  });
}
