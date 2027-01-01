export function accountKey(user, name) {
  const id = user?.id ?? user?._id;
  if (id == null || String(id).trim() === '') throw new Error('Account ID required');
  return 'auralis:' + encodeURIComponent(id) + ':' + name;
}

export function readHistory(storage, key) {
  try {
    const data = JSON.parse(storage.getItem(key));
    return Array.isArray(data) ? data.filter(item => item?.id && Array.isArray(item.messages)) : [];
  } catch {
    return [];
  }
}

export function readChatMode(historyKey) {
  try {
    const mode = localStorage.getItem(historyKey + ':mode');
    return ['device', 'provider', 'tutor'].includes(mode) ? mode : 'tutor';
  } catch { return 'tutor'; }
}
