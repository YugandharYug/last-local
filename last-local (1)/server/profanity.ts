// Lightweight moderation and safe text normalization for nicknames, room names, and chat.

const BLOCKED_TERMS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'chutiya',
  'madarchod',
  'bhenchod',
  'slur',
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function sanitizePlainText(input: string, maxLength: number): string {
  const cleaned = input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLength);
}

export function filterProfanity(input: string): string {
  let result = input;
  for (const term of BLOCKED_TERMS) {
    const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi');
    result = result.replace(pattern, (match) => '*'.repeat(match.length));
  }
  return result;
}

export function cleanNickname(raw: string): string {
  const base = sanitizePlainText(raw, 22);
  return filterProfanity(base);
}

export function cleanChatMessage(raw: string): string {
  const base = sanitizePlainText(raw, 240);
  return filterProfanity(base);
}

export function cleanRoomName(raw: string): string {
  const base = sanitizePlainText(raw, 36);
  return filterProfanity(base);
}
