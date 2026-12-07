import Link from 'next/link';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { BookOpen, Compass, Home } from 'lucide-react';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      <Header />
      <main className="flex-1 flex flex-col items-center justify-center px-4 py-20 text-center space-y-5">
        <div className="w-16 h-16 rounded-3xl bg-brand-500/10 border border-brand-500/20 text-brand-500 flex items-center justify-center shadow-sm">
          <BookOpen className="w-8 h-8" />
        </div>
        <div className="space-y-2 max-w-md">
          <span className="text-xs font-black uppercase tracking-widest text-brand-500">404 • Chapter Missing</span>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Page Not Found</h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
            The story, chapter, or page you are looking for may have moved or is no longer available in the library.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-brand-500 hover:bg-brand-600 text-white font-bold text-xs shadow-md shadow-brand-500/25 transition-all"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
          <Link
            href="/browse"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-brand-500 text-slate-700 dark:text-slate-200 font-bold text-xs transition-all"
          >
            <Compass className="w-4 h-4 text-brand-500" />
            <span>Browse Stories</span>
          </Link>
        </div>
      </main>
      <Footer />
    </div>
  );
}
