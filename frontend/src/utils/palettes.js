export const palettes = [
  { id: 'light', label: 'Warm Ivory + Charcoal', mode: 'light', page: '#F5F1E8', panel: '#FFFEFA', ink: '#242424', action: '#30343B', muted: '#686868', border: '#DDD8CE', hover: '#EAE5DA', subtle: '#EDE8DE' },
  { id: 'sage', label: 'Sage + Cream', mode: 'light', page: '#F1F3E8', panel: '#FFFDF3', ink: '#202F28', action: '#355B49', muted: '#54665C', border: '#CED7C9', hover: '#DFE8D8', subtle: '#E6EDDF' },
  { id: 'lavender', label: 'Lavender + Slate', mode: 'light', page: '#F3F0FA', panel: '#FFFDFF', ink: '#29283C', action: '#514777', muted: '#636078', border: '#DCD5EB', hover: '#E4DCF4', subtle: '#EBE5F7' },
  { id: 'rose', label: 'Rose + Sand', mode: 'light', page: '#F8EFE8', panel: '#FFFCF7', ink: '#39292B', action: '#803F51', muted: '#735A59', border: '#E4D1C8', hover: '#F0DCD7', subtle: '#F4E5DF' },
  { id: 'midnight', label: 'Midnight Blue', mode: 'dark', page: '#0C182C', panel: '#152641', ink: '#EFF6FF', action: '#A5CDFF', muted: '#B7C8E0', border: '#354E70', hover: '#294364', subtle: '#1D3454' },
  { id: 'dark', label: 'Obsidian Dark', mode: 'dark', page: '#070b1b', panel: '#0F172A', ink: '#F8FAFC', action: '#6853D1' },
];

export const resolvePalette = id => palettes.find(item => item.id === id) ?? palettes[0];

export function oppositePalette(id, saved) {
  const mode = resolvePalette(id).mode === 'dark' ? 'light' : 'dark';
  const last = resolvePalette(saved[mode]);
  return last.mode === mode ? last.id : mode;
}

export function applyPalette(root, current) {
  const tokens = { page: 'page', panel: 'panel', text: 'ink', primary: 'action',
    muted: 'muted', border: 'border', hover: 'hover', subtle: 'subtle' };
  for (const [token, field] of Object.entries(tokens)) {
    // Obsidian uses the original translucent surfaces and gradients.
    if (current.id === 'dark') root.style.removeProperty('--ui-' + token);
    else root.style.setProperty('--ui-' + token, current[field]);
  }
}
