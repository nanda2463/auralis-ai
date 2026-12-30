import { useEffect, useRef, useState } from 'react';

export default function StudySources({ onUse }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [pages, setPages] = useState([]);
  const current = useRef(null);
  useEffect(() => () => current.current?.abort(), []);

  async function search(event) {
    event.preventDefault();
    if (!query.trim()) return;
    current.current?.abort();
    const controller = current.current = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    setPages([]);
    setStatus('Searching…');
    try {
      const params = new URLSearchParams({
        action: 'query', generator: 'search', gsrsearch: query.trim(), gsrlimit: '3',
        prop: 'extracts', exintro: '1', explaintext: '1', exchars: '450', exlimit: '3', format: 'json', origin: '*',
      });
      const response = await fetch('https://en.wikipedia.org/w/api.php?' + params, {
        credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (current.current !== controller) return;
      if (data.error) throw new Error();
      const matches = Object.values(data.query?.pages || {}).filter(p =>
        Number.isInteger(p.pageid) && typeof p.title === 'string' && typeof p.extract === 'string' && p.extract.trim()
      ).sort((a,b) => a.index - b.index);
      setPages(matches);
      setStatus(matches.length ? '' : 'No articles found. Try a broader topic.');
    } catch {
      if (current.current === controller) setStatus('Search unavailable. Try again later.');
    } finally { clearTimeout(timeout); }
  }

  return <details className="text-sm max-h-52 overflow-auto mx-4 my-1 shrink-0">
    <summary className="cursor-pointer">Find a reference</summary>
    <p className="my-2">Only this search goes to Wikipedia. For exam rules, use the official notice.</p>
    <form className="flex gap-2" onSubmit={search}>
      <input aria-label="Wikipedia topic" className="input-field min-w-0" maxLength={120} value={query}
        onChange={e => setQuery(e.target.value)} placeholder="Search a public topic" />
      <button className="btn-secondary" disabled={!query.trim()}>Search</button>
    </form>
    <p role="status">{status}</p>
    {pages.map(page => {
      const url = 'https://en.wikipedia.org/?curid=' + page.pageid;
      return <article className="my-3" key={page.pageid}>
        <a className="underline" href={url} target="_blank" rel="noreferrer">{page.title}</a>
        <p>{page.extract}</p>
        <button type="button" className="underline" onClick={() => onUse(
          '\n\n[Wikipedia reference: ' + page.title + ' · ' + url + ']\n' + page.extract
        )}>Add excerpt to draft</button>
      </article>;
    })}
  </details>;
}
