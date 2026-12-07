'use client';
import { useState } from 'react';
import Link from 'next/link';
import BrandLogo from '@/components/BrandLogo';
import { useApp } from '@/context/AppContext';
import { IS_STATIC_EXPORT } from '@/lib/staticMode';
import { BookOpen, Globe, Heart, MessageCircle, Mail, CheckCircle } from 'lucide-react';

export default function Footer() {
  const { lang, setLang, t, cmsConfig } = useApp();
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
  const [newsletterMsg, setNewsletterMsg] = useState('');

  const handleNewsletterSubmit = async (e) => {
    e.preventDefault();
    const clean = newsletterEmail.trim();
    if (!clean) return;
    setNewsletterStatus('loading');
    setNewsletterMsg('');
    try {
      const endpoint = IS_STATIC_EXPORT ? '/api/newsletter.php' : '/api/newsletter';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: clean, source: 'footer' })
      });
      const data = await res.json();
      if (data?.success) {
        setNewsletterStatus('success');
        setNewsletterMsg(data.message || 'Subscribed!');
        setNewsletterEmail('');
      } else {
        setNewsletterStatus('error');
        setNewsletterMsg(data?.error || 'Subscription failed.');
      }
    } catch {
      setNewsletterStatus('error');
      setNewsletterMsg('Network error. Please try again.');
    }
  };

  const socialLinks = cmsConfig?.socialLinks || {
    instagram: { enabled: true, url: "https://instagram.com/avoralibrary", label: "Instagram" },
    x: { enabled: true, url: "https://x.com/avoralibrary", label: "X (Twitter)" },
    facebook: { enabled: true, url: "https://facebook.com/avoralibrary", label: "Facebook" },
    tiktok: { enabled: true, url: "https://tiktok.com/@avoralibrary", label: "TikTok" },
    discord: { enabled: true, url: "https://discord.gg/avoralibrary", label: "Discord" },
    youtube: { enabled: false, url: "https://youtube.com/@avoralibrary", label: "YouTube" }
  };

  const footerConfig = cmsConfig?.footerConfig || {
    tagline: "A responsive, multilingual serialized storytelling web platform and Progressive Web App (PWA). Connecting authors and passionate readers worldwide.",
    copyrightText: `© ${new Date().getFullYear()} Avora Library Platform. All original rights reserved.`,
    showSocialLinks: true,
    showLanguageSelector: true,
    showLegalLinks: true
  };

  const renderSocialIcon = (key) => {
    switch (key) {
      case 'x':
        return <span className="font-black text-xs">𝕏</span>;
      case 'facebook':
        return (
          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
            <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
          </svg>
        );
      case 'instagram':
        return (
          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
          </svg>
        );
      case 'tiktok':
        return (
          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
            <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.27 1.76-.22 1.02.04 2.11.72 2.87.65.75 1.66 1.13 2.65 1.05.95-.03 1.87-.52 2.37-1.33.32-.51.48-1.11.47-1.71V.02z"/>
          </svg>
        );
      case 'discord':
        return <MessageCircle className="w-3.5 h-3.5" />;
      case 'youtube':
        return (
          <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
            <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
          </svg>
        );
      default:
        return <span className="font-black text-xs">{key.substring(0, 2).toUpperCase()}</span>;
    }
  };

  const activeSocials = Object.entries(socialLinks).filter(([_, item]) => item && item.enabled);

  return (
    <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 text-xs transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-8 lg:gap-10">
          
          {/* Brand & Language Column */}
          <div className="col-span-2 md:col-span-3 lg:col-span-2 space-y-4 pr-0 lg:pr-4">
            <Link href="/" className="inline-flex items-center group py-1 max-w-full" title="Avora Library">
              <BrandLogo size="default" />
            </Link>
            <p className="max-w-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              {footerConfig.tagline}
            </p>

            {/* Social Media Links (CMS Managed: Show/Hide & Custom URLs) */}
            {footerConfig.showSocialLinks !== false && activeSocials.length > 0 && (
              <div className="flex items-center gap-2.5 pt-1 text-slate-400 flex-wrap">
                {activeSocials.map(([key, item]) => (
                  <a 
                    key={key}
                    href={item.url || '#'} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:text-brand-500 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center justify-center" 
                    title={item.label || key}
                    aria-label={item.label || key}
                  >
                    {renderSocialIcon(key)}
                  </a>
                ))}
              </div>
            )}

            {/* Language Selector */}
            {footerConfig.showLanguageSelector !== false && (
              <div className="flex items-center gap-2 pt-2">
                <Globe className="w-4 h-4 text-slate-400" />
                <select 
                  value={lang}
                  onChange={(e) => setLang(e.target.value)}
                  className="bg-slate-100 dark:bg-slate-800 border-none rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 outline-none cursor-pointer"
                  aria-label="Footer language selector"
                >
                  <option value="en">English (US)</option>
                  <option value="ka">ქართული (GE)</option>
                  <option value="hi">हिन्दी (IN)</option>
                  <option value="es">Español (ES)</option>
                </select>
              </div>
            )}

            {/* Compact Reader Digest Newsletter Form */}
            <div className="pt-2 max-w-xs">
              {newsletterStatus === 'success' ? (
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{newsletterMsg}</span>
                </div>
              ) : (
                <form onSubmit={handleNewsletterSubmit} className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
                    <Mail className="w-3 h-3 text-brand-500" /> Weekly Story Digest
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="email"
                      required
                      value={newsletterEmail}
                      onChange={(e) => setNewsletterEmail(e.target.value)}
                      placeholder="reader@email.com"
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-white outline-none focus:ring-1 focus:ring-brand-500"
                    />
                    <button
                      type="submit"
                      disabled={newsletterStatus === 'loading'}
                      className="px-3 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      {newsletterStatus === 'loading' ? '...' : 'Join'}
                    </button>
                  </div>
                  {newsletterStatus === 'error' && newsletterMsg && (
                    <p className="text-[10px] text-rose-500 font-semibold">{newsletterMsg}</p>
                  )}
                </form>
              )}
            </div>
          </div>

          {/* Col 1: Discovery */}
          <div className="space-y-3">
            <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">{t.browse}</h4>
            <ul className="space-y-2">
              {!cmsConfig?.pagesContent?.browse?.deleted && (
                <>
                  <li><Link href="/browse?sort=trending" className="hover:text-brand-500">{t.trendingNow}</Link></li>
                  <li><Link href="/browse?filter=originals" className="hover:text-brand-500">{t.houseOriginals}</Link></li>
                  <li><Link href="/browse?filter=picks" className="hover:text-brand-500">{t.mustRead}</Link></li>
                  <li><Link href="/browse" className="hover:text-brand-500">{t.genreLibrary}</Link></li>
                </>
              )}
              {!cmsConfig?.pagesContent?.contests?.deleted && (
                <li><Link href="/contests" className="hover:text-brand-500">{t.contests}</Link></li>
              )}
            </ul>
          </div>

          {/* Col 2: Community & Writers */}
          <div className="space-y-3">
            <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">Creators & Fandom</h4>
            <ul className="space-y-2">
              {!cmsConfig?.pagesContent?.community?.deleted && (
                <li><Link href="/community" className="hover:text-brand-500">Fandom Spaces</Link></li>
              )}
              <li><Link href="/write" className="hover:text-brand-500">Author Studio</Link></li>
              {!cmsConfig?.pagesContent?.writers?.deleted && (
                <li><Link href="/writers" className="hover:text-brand-500">Writer Hub</Link></li>
              )}
              {!cmsConfig?.pagesContent?.guidelines?.deleted && (
                <li><Link href="/guidelines" className="hover:text-brand-500">{t.guidelines}</Link></li>
              )}
              {!cmsConfig?.pagesContent?.blog?.deleted && (
                <li><Link href="/blog" className="hover:text-brand-500">{t.blog}</Link></li>
              )}
            </ul>
          </div>

          {/* Col 3: Company */}
          <div className="space-y-3">
            <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">Company</h4>
            <ul className="space-y-2">
              {!cmsConfig?.pagesContent?.about?.deleted && (
                <li><Link href="/about" className="hover:text-brand-500">{cmsConfig?.pagesContent?.about?.title || 'About Avora Library'}</Link></li>
              )}
              {!cmsConfig?.pagesContent?.careers?.deleted && (
                <li><Link href="/careers" className="hover:text-brand-500">{cmsConfig?.pagesContent?.careers?.title || 'Careers'}</Link></li>
              )}
              {!cmsConfig?.pagesContent?.press?.deleted && (
                <li><Link href="/press" className="hover:text-brand-500">{cmsConfig?.pagesContent?.press?.title || 'Press Kit'}</Link></li>
              )}
              {!cmsConfig?.pagesContent?.partnerships?.deleted && (
                <li><Link href="/partnerships" className="hover:text-brand-500">{cmsConfig?.pagesContent?.partnerships?.title || 'Brand Partnerships'}</Link></li>
              )}
              {!cmsConfig?.pagesContent?.contact?.deleted && (
                <li><Link href="/contact" className="hover:text-brand-500">{cmsConfig?.pagesContent?.contact?.title || t.contactUs}</Link></li>
              )}
            </ul>
          </div>

          {/* Col 4: Legal & Policies */}
          {footerConfig.showLegalLinks !== false && (
            <div className="space-y-3">
              <h4 className="font-bold text-slate-900 dark:text-white uppercase tracking-wider text-[11px]">Legal & Policies</h4>
              <ul className="space-y-2">
                {!cmsConfig?.pagesContent?.terms?.deleted && (
                  <li><Link href="/terms" className="hover:text-brand-500">{cmsConfig?.pagesContent?.terms?.title || t.terms}</Link></li>
                )}
                {!cmsConfig?.pagesContent?.privacy?.deleted && (
                  <li><Link href="/privacy" className="hover:text-brand-500">{cmsConfig?.pagesContent?.privacy?.title || t.privacy}</Link></li>
                )}
                {!cmsConfig?.pagesContent?.dmca?.deleted && (
                  <li><Link href="/dmca" className="hover:text-brand-500">{cmsConfig?.pagesContent?.dmca?.title || t.dmca}</Link></li>
                )}
                {!cmsConfig?.pagesContent?.contentPolicy?.deleted && (
                  <li><Link href="/content-policy" className="hover:text-brand-500">{cmsConfig?.pagesContent?.contentPolicy?.title || 'Content Policy'}</Link></li>
                )}
                {!cmsConfig?.pagesContent?.accessibility?.deleted && (
                  <li><Link href="/accessibility" className="hover:text-brand-500">{cmsConfig?.pagesContent?.accessibility?.title || 'Accessibility'}</Link></li>
                )}
                {!cmsConfig?.pagesContent?.paymentPolicy?.deleted && (
                  <li><Link href="/payment-policy" className="hover:text-brand-500">{cmsConfig?.pagesContent?.paymentPolicy?.title || 'Payment Policy'}</Link></li>
                )}
                {!cmsConfig?.pagesContent?.help?.deleted && (
                  <li><Link href="/help" className="hover:text-brand-500">{cmsConfig?.pagesContent?.help?.title || t.helpCenter}</Link></li>
                )}
              </ul>
            </div>
          )}

        </div>

        <div className="mt-12 pt-6 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4 text-slate-400">
          <p>{footerConfig.copyrightText || `© ${new Date().getFullYear()} Avora Library Platform. All original rights reserved.`}</p>
          <p className="flex items-center gap-1">
            Built with <Heart className="w-3 h-3 text-rose-500 fill-rose-500" /> for serialized storytelling &amp; PWA readers worldwide
          </p>
        </div>
      </div>
    </footer>
  );
}
