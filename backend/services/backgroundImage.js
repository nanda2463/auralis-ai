// Derive the public extension from a recognized header and matching MIME.
export function backgroundExtension(bytes, mime) {
  const header = bytes.subarray(0, 12).toString('latin1');
  if (mime === 'image/jpeg' && header.startsWith('\xff\xd8\xff')) return '.jpg';
  if (mime === 'image/png' && header.startsWith('\x89PNG\r\n\x1a\n')) return '.png';
  if (mime === 'image/webp' && header.startsWith('RIFF') && header.endsWith('WEBP') && header.length === 12) return '.webp';
  if (mime === 'image/avif' && /^ftypavi[fs]$/.test(header.slice(4))) return '.avif';
  return null;
}
