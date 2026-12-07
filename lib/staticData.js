import {
  initialStories,
  initialBlogPosts,
  initialRegisteredUsers,
  initialCmsConfig
} from './data';
import staticSnapshot from './staticSnapshot.json';

/**
 * Returns stories merged from seed data + optional build-time Hostinger DB snapshot.
 */
export function getMergedInitialStories() {
  const snapshotStories = Array.isArray(staticSnapshot?.stories) ? staticSnapshot.stories : [];
  if (snapshotStories.length === 0) return initialStories;

  const map = new Map();
  initialStories.forEach(s => {
    if (s) map.set(String(s.slug || s.id), s);
  });
  snapshotStories.forEach(s => {
    if (s) {
      const key = String(s.slug || s.id);
      map.set(key, { ...(map.get(key) || {}), ...s });
    }
  });
  return Array.from(map.values());
}

export function getMergedInitialCmsConfig() {
  if (staticSnapshot?.cmsConfig && typeof staticSnapshot.cmsConfig === 'object') {
    return {
      ...initialCmsConfig,
      ...staticSnapshot.cmsConfig,
      branding: {
        ...initialCmsConfig.branding,
        ...(staticSnapshot.cmsConfig.branding || {})
      },
      pwaSection: {
        ...initialCmsConfig.pwaSection,
        ...(staticSnapshot.cmsConfig.pwaSection || {})
      },
      socialLinks: {
        ...initialCmsConfig.socialLinks,
        ...(staticSnapshot.cmsConfig.socialLinks || {})
      },
      footerConfig: {
        ...initialCmsConfig.footerConfig,
        ...(staticSnapshot.cmsConfig.footerConfig || {})
      },
      pagesContent: {
        ...initialCmsConfig.pagesContent,
        ...(staticSnapshot.cmsConfig.pagesContent || {})
      }
    };
  }
  return initialCmsConfig;
}

export function getAllStaticStorySlugs() {
  const merged = getMergedInitialStories();
  const slugs = new Set(['_']);
  merged.forEach(s => {
    if (s?.slug && !String(s.slug).includes('/')) {
      slugs.add(String(s.slug));
    }
  });
  return Array.from(slugs).map(slug => ({ slug }));
}

export function getAllStaticBlogSlugs() {
  const slugs = new Set(['_']);
  (initialBlogPosts || []).forEach(b => {
    if (b?.slug && !String(b.slug).includes('/')) {
      slugs.add(String(b.slug));
    }
  });
  return Array.from(slugs).map(slug => ({ slug }));
}

export function getAllStaticProfileUsernames() {
  const usernames = new Set(['_', 'author', 'reader', 'avoralibrary']);
  getMergedInitialStories().forEach(s => {
    if (s?.authorUsername && !String(s.authorUsername).includes('/')) {
      usernames.add(String(s.authorUsername).toLowerCase());
    }
  });
  (initialRegisteredUsers || []).forEach(u => {
    if (u?.username && !String(u.username).includes('/')) {
      usernames.add(String(u.username).toLowerCase());
    }
  });
  return Array.from(usernames).map(username => ({ username }));
}
