import StoryDetailClient from './StoryDetailClient';
import { getAllStaticStorySlugs } from '@/lib/staticData';

export function generateStaticParams() {
  return getAllStaticStorySlugs();
}

export default function StoryDetailPage() {
  return <StoryDetailClient />;
}
