'use client';
import { SessionProvider } from 'next-auth/react';
import { IS_STATIC_EXPORT } from '@/lib/staticMode';

export default function AuthProvider({ children }) {
  if (IS_STATIC_EXPORT) {
    return <>{children}</>;
  }
  return (
    <SessionProvider>
      {children}
    </SessionProvider>
  );
}
