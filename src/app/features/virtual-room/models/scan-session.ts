const SESSION_KEY = 'muvia.room.scan.request';
const LIFETIME = 30 * 60 * 1000;
// Switch to Apple's invocation URL after publishing the default App Clip experience.
const CLIP_PUBLISHED = false;

export function scannerLink(origin: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const token = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, expires: Date.now() + LIFETIME }));
  const link = new URL(CLIP_PUBLISHED
    ? 'https://appclip.apple.com/id?p=app.muvia.scan.Clip'
    : 'muviascan://scan');
  link.searchParams.set('origin', origin);
  link.searchParams.set('session', token);
  return link.href;
}

export function consumeScanSession(token: string | null): boolean {
  if (!token || !/^[a-f0-9]{32}$/.test(token)) return false;
  try {
    const request: unknown = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null');
    if (!request || typeof request !== 'object' || !('token' in request) ||
        request.token !== token || !('expires' in request) || typeof request.expires !== 'number') {
      return false;
    }
    localStorage.removeItem(SESSION_KEY);
    return request.expires > Date.now();
  } catch {
    return false;
  }
}
