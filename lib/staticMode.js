export const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true';

/**
 * Safely extract a dynamic route parameter on Hostinger static export when Apache
 * rewrites an unseen slug (e.g., /story/my-custom-story/) to the static shell (/story/_/index.html).
 */
export function resolveClientRouteParam(rawParam, expectedSegmentPrefix) {
  const paramStr = typeof rawParam === 'string'
    ? rawParam
    : Array.isArray(rawParam)
      ? rawParam[0] || ''
      : '';

  if (typeof window !== 'undefined' && (!paramStr || paramStr === '_')) {
    const parts = window.location.pathname.split('/').filter(Boolean);
    if (parts[0] === expectedSegmentPrefix && parts[1] && parts[1] !== '_') {
      try {
        return decodeURIComponent(parts[1]);
      } catch {
        return parts[1];
      }
    }
  }

  return paramStr;
}
