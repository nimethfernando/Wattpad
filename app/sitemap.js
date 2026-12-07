import { getMergedInitialStories } from '@/lib/staticData';
import { initialBlogPosts } from '@/lib/data';

export default async function sitemap() {
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.avoralibrary.com').replace(/\/$/, '');

  const staticRoutes = [
    '',
    '/browse',
    '/community',
    '/contests',
    '/write',
    '/blog',
    '/help',
    '/contact',
    '/terms',
    '/privacy',
    '/dmca',
    '/content-policy',
    '/payment-policy',
    '/accessibility',
    '/about',
    '/guidelines',
    '/writers',
    '/careers',
    '/press',
    '/partnerships'
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: new Date().toISOString(),
    changeFrequency: 'daily',
    priority: route === '' ? 1.0 : 0.8,
  }));

  const stories = getMergedInitialStories();
  const storyRoutes = stories
    .filter((s) => s?.slug)
    .map((s) => ({
      url: `${baseUrl}/story/${s.slug}`,
      lastModified: new Date().toISOString(),
      changeFrequency: 'weekly',
      priority: 0.9,
    }));

  const blogRoutes = (initialBlogPosts || [])
    .filter((b) => b?.slug)
    .map((b) => ({
      url: `${baseUrl}/blog/${b.slug}`,
      lastModified: new Date().toISOString(),
      changeFrequency: 'monthly',
      priority: 0.7,
    }));

  return [...staticRoutes, ...storyRoutes, ...blogRoutes];
}
