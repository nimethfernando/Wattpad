import ProfileClient from './ProfileClient';
import { getAllStaticProfileUsernames } from '@/lib/staticData';

export function generateStaticParams() {
  return getAllStaticProfileUsernames();
}

export default function ProfilePage() {
  return <ProfileClient />;
}
