import ReaderClient from './ReaderClient';
import { getAllStaticStorySlugs } from '@/lib/staticData';

export function generateStaticParams() {
  return getAllStaticStorySlugs();
}

export default function ReaderPage() {
  return <ReaderClient />;
}
