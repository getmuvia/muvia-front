export type ArPlatform = 'quick-look' | 'webxr' | 'insecure' | 'unsupported';

export async function detectArPlatform(): Promise<ArPlatform> {
  try {
    if (document.createElement('a').relList.supports('ar')) return 'quick-look';
  } catch {
    // Some browsers expose relList without a supported token list for anchors.
  }
  if (!window.isSecureContext) return 'insecure';
  const supported = await navigator.xr?.isSessionSupported('immersive-ar').catch(() => false);
  return supported ? 'webxr' : 'unsupported';
}
