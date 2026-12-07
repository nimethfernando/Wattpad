import BlogArticleClient from './BlogArticleClient';
import { getAllStaticBlogSlugs } from '@/lib/staticData';

export function generateStaticParams() {
  return getAllStaticBlogSlugs();
}

export default function BlogArticlePage() {
  return <BlogArticleClient />;
}
