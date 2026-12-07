'use client';
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  BookOpen,
  Wand2,
  Image as ImageIcon,
  Settings,
  Save,
  Send,
  Trash2,
  Plus,
  RefreshCw,
  Edit3,
  Eye,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Layers,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Upload,
  Power,
  Cpu,
  Palette,
  FileText,
  ExternalLink,
  Key,
  Play,
  ListChecks,
  X
} from 'lucide-react';
import { processImageFile } from '@/lib/imageUtils';
import { IS_STATIC_EXPORT } from '@/lib/staticMode';

const PROMPT_PRESETS = [
  {
    label: '✨ Epic Fantasy Novel (24p)',
    title: 'The Clockwork Library of Starlight',
    genre: 'Fantasy',
    bookFormat: 'novel',
    targetPages: 24,
    ageRating: '13+',
    tone: 'Atmospheric & Page-Turning',
    artStyle: 'Cinematic Dark Fantasy',
    illustrationDensity: 'key_scenes',
    prompt: 'A young archivist discovers a forgotten subterranean library beneath a rain-soaked clocktower city where ancient books rewrite reality whenever read aloud during a lunar eclipse. Together with a reluctant sky-cartographer, she must unlock seven sealed volumes before a secret order uses the final chapter to erase history.'
  },
  {
    label: '🎨 Kids Picture Storybook (22p)',
    title: 'Milo and the Cloud-Ship Explorers',
    genre: 'Kids Books',
    bookFormat: 'picture_book',
    targetPages: 22,
    ageRating: '3+',
    tone: 'Warm, Whimsical & Heartwarming',
    artStyle: 'Warm Watercolor Storybook',
    illustrationDensity: 'every_page',
    prompt: 'A curious eight-year-old boy named Milo folds a magical glowing paper airship and sails above the rainbow clouds with his best friend Pippa and a wise little owl to help a lost baby star find its way home to its constellation before sunrise.'
  },
  {
    label: '🚀 Sci-Fi Mystery Novel (26p)',
    title: 'Echoes Beneath Europa Station',
    genre: 'Science Fiction',
    bookFormat: 'novel',
    targetPages: 26,
    ageRating: '13+',
    tone: 'Suspenseful & Cinematic',
    artStyle: 'Atmospheric Sci-Fi Concept Art',
    illustrationDensity: 'key_scenes',
    prompt: 'In the year 2148, a deep-sea geologist stationed in the abyssal ocean beneath Jupiter’s frozen moon Europa intercepts a rhythmic harmonic signal coming from a buried crystalline monolith. As communications with Earth cut out, the crew uncovers a message meant for humanity centuries ago.'
  },
  {
    label: '🔍 Historical Mystery (28p)',
    title: 'The Velvet Cipher of Venice',
    genre: 'Mystery',
    bookFormat: 'novel',
    targetPages: 28,
    ageRating: '16+',
    tone: 'Rich, Literary & Intriguing',
    artStyle: 'Classic Oil Painting Editorial',
    illustrationDensity: 'key_scenes',
    prompt: 'During the winter carnival of 1894 in Venice, a brilliant portrait restorer discovers hidden astronomical ciphers painted beneath the varnish of a missing Renaissance masterpiece, pulling her into a high-stakes race across lantern-lit canals and secret guild archives.'
  }
];

const ART_STYLES = [
  'Cinematic Editorial Book Art',
  'Cinematic Dark Fantasy',
  'Warm Watercolor Storybook',
  'Classic Oil Painting Editorial',
  'Atmospheric Sci-Fi Concept Art',
  'Anime Cel-Shaded Illustration',
  'Whimsical Fairy Tale Gouache',
  'Noir Ink & Gold Foil'
];

const WRITING_TONES = [
  'Atmospheric & Page-Turning',
  'Warm, Whimsical & Heartwarming',
  'Suspenseful & Cinematic',
  'Rich, Literary & Intriguing',
  'Fast-Paced Adventure',
  'Emotional & Romantic',
  'Educational & Inspiring'
];

export default function AiBookStudio({
  genres = [],
  onBookPublished,
  addAuditLog,
  onKillSwitchChange
}) {
  const [subTab, setSubTab] = useState('generate'); // 'generate' | 'drafts' | 'queue' | 'config'
  const [config, setConfig] = useState(null);
  const [providers, setProviders] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [loadingInit, setLoadingInit] = useState(true);
  const [bannerNotice, setBannerNotice] = useState(null); // { type: 'success'|'error'|'info', text }

  // Generation Form State
  const [genForm, setGenForm] = useState({
    prompt: '',
    customTitle: '',
    authorName: 'Avora Studio AI',
    genre: 'Fantasy',
    bookFormat: 'novel', // 'novel' | 'picture_book'
    targetPages: 24,
    ageRating: '13+',
    tone: 'Atmospheric & Page-Turning',
    artStyle: 'Cinematic Editorial Book Art',
    illustrationDensity: 'key_scenes'
  });

  // Live Generation Progress State
  const [isGenerating, setIsGenerating] = useState(false);
  const [genProgress, setGenProgress] = useState({
    step: '',
    percent: 0,
    pagesWritten: 0,
    totalPages: 24,
    wordCount: 0,
    coverUrl: '',
    title: '',
    logs: []
  });
  const cancelGenRef = useRef(false);

  // Editorial Review / Pre-Publish Editor State
  const [editingDraft, setEditingDraft] = useState(null);
  const [selectedPageIdx, setSelectedPageIdx] = useState(0);
  const [previewMode, setPreviewMode] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isRegeneratingImg, setIsRegeneratingImg] = useState(false);
  const [isRewritingPage, setIsRewritingPage] = useState(false);
  const [rewriteInstruction, setRewriteInstruction] = useState('');

  // Queue Add Form State
  const [newQueueItem, setNewQueueItem] = useState({
    title: '',
    prompt: '',
    genre: 'Fantasy',
    bookFormat: 'novel',
    targetPages: 24,
    ageRating: '13+',
    artStyle: 'Cinematic Editorial Book Art'
  });

  // Config Form State
  const [configSaving, setConfigSaving] = useState(false);
  const [openaiKeyInput, setOpenaiKeyInput] = useState('');
  const [geminiKeyInput, setGeminiKeyInput] = useState('');

  const showNotice = useCallback((type, text) => {
    setBannerNotice({ type, text });
    setTimeout(() => {
      setBannerNotice(prev => (prev?.text === text ? null : prev));
    }, 6500);
  }, []);

  const loadAll = useCallback(async () => {
    if (IS_STATIC_EXPORT) {
      setConfig({
        aiEnabled: false,
        llmProvider: 'fallback',
        imageProvider: 'svg_studio',
        promptQueue: []
      });
      setProviders({ llm: 'fallback', image: 'svg_studio' });
      setLoadingInit(false);
      return;
    }
    try {
      const [cfgRes, draftsRes] = await Promise.all([
        fetch('/api/ai-books/config', { cache: 'no-store' }),
        fetch('/api/ai-books/drafts', { cache: 'no-store' })
      ]);
      const cfgData = await cfgRes.json();
      const draftsData = await draftsRes.json();

      if (cfgData?.success) {
        setConfig(cfgData.config);
        setProviders(cfgData.providers);
        setOpenaiKeyInput(cfgData.config?.openaiApiKey || '');
        setGeminiKeyInput(cfgData.config?.geminiApiKey || '');
        if (cfgData.config?.defaultAuthorName) {
          setGenForm(prev => ({
            ...prev,
            authorName: prev.authorName === 'Avora Studio AI' ? cfgData.config.defaultAuthorName : prev.authorName,
            targetPages: cfgData.config.defaultPageCount || prev.targetPages
          }));
        }
      }
      if (draftsData?.success) {
        setDrafts(draftsData.drafts || []);
      }
    } catch (err) {
      console.error('[AiBookStudio] load error:', err);
    } finally {
      setLoadingInit(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ==========================================
  // 1. MULTI-STEP AI BOOK GENERATOR (20-30 PAGES)
  // ==========================================
  const runFullBookGeneration = async (payload) => {
    if (!payload.prompt || !payload.prompt.trim()) {
      showNotice('error', 'Please enter a book prompt or story premise before generating.');
      return;
    }
    if (config && config.aiEnabled === false) {
      showNotice('error', 'AI Book Studio is paused by the Master Kill Switch. Re-enable it in AI Configuration.');
      return;
    }

    cancelGenRef.current = false;
    setIsGenerating(true);
    const totalPages = Math.max(20, Math.min(30, Number(payload.targetPages) || 24));
    const logs = [`[1/3] Architecting ${totalPages}-page book blueprint & bespoke cover art...`];
    setGenProgress({
      step: `Architecting ${totalPages}-page outline & generating cover art...`,
      percent: 8,
      pagesWritten: 0,
      totalPages,
      wordCount: 0,
      coverUrl: '',
      title: payload.customTitle || 'Generating Title...',
      logs
    });

    try {
      // Step 1: Outline + Cover Artwork
      const outRes = await fetch('/api/ai-books/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'outline',
          ...payload,
          targetPages: totalPages
        })
      });
      const outData = await outRes.json();
      if (!outRes.ok || !outData.success) {
        throw new Error(outData.error || 'Failed to generate book outline');
      }

      let currentDraft = outData.draft;
      logs.push(`✓ Blueprint complete: "${currentDraft.title}" (${totalPages} pages outlined)`);
      logs.push(`✓ Cover artwork generated via ${currentDraft.coverProvider || 'Artwork Studio'}`);

      setGenProgress(prev => ({
        ...prev,
        step: `Cover ready! Writing pages 1–4 of ${totalPages}...`,
        percent: 16,
        title: currentDraft.title,
        coverUrl: currentDraft.cover,
        logs: [...logs]
      }));

      // Step 2: Batched Chapter/Page Writing + Scene Illustrations
      let startPage = 1;
      const batchSize = 4;

      while (startPage <= totalPages) {
        if (cancelGenRef.current) {
          logs.push('⚠ Generation paused by Admin. Progress saved as Draft!');
          setGenProgress(prev => ({ ...prev, step: 'Paused — saved in Drafts', logs: [...logs] }));
          break;
        }

        const endPage = Math.min(totalPages, startPage + batchSize - 1);
        setGenProgress(prev => ({
          ...prev,
          step: `Writing Pages ${startPage}–${endPage} of ${totalPages} & generating scene artwork...`,
          logs: [...logs, `[Writing] Pages ${startPage}–${endPage} / ${totalPages}...`]
        }));

        const batchRes = await fetch('/api/ai-books/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'write-batch',
            draftId: currentDraft.id,
            startPage,
            batchSize
          })
        });
        const batchData = await batchRes.json();
        if (!batchRes.ok || !batchData.success) {
          throw new Error(batchData.error || `Failed writing pages ${startPage}-${endPage}`);
        }

        currentDraft = batchData.draft;
        const pct = Math.min(98, Math.round(16 + (currentDraft.pagesWritten / totalPages) * 82));
        logs.push(`✓ Completed Pages ${startPage}–${endPage} (${(currentDraft.wordCount || 0).toLocaleString()} words total)`);

        setGenProgress(prev => ({
          ...prev,
          percent: pct,
          pagesWritten: currentDraft.pagesWritten || endPage,
          wordCount: currentDraft.wordCount || 0,
          logs: [...logs]
        }));

        if (batchData.done || !batchData.nextStartPage) break;
        startPage = batchData.nextStartPage;
      }

      logs.push(`🎉 Book "${currentDraft.title}" (${currentDraft.pagesWritten} pages, ${(currentDraft.wordCount || 0).toLocaleString()} words) is ready for Admin Editorial Review!`);
      setGenProgress(prev => ({
        ...prev,
        step: 'Complete! Opening Pre-Publish Editorial Studio...',
        percent: 100,
        logs: [...logs]
      }));

      // Refresh drafts list and open directly in the Pre-Publish Editor
      await loadAll();
      if (addAuditLog) {
        addAuditLog('AI Book Draft Generated', `${currentDraft.title} (${currentDraft.pagesWritten} pages)`);
      }

      setTimeout(() => {
        setEditingDraft(currentDraft);
        setSelectedPageIdx(0);
        setPreviewMode(false);
        setSubTab('drafts');
        setIsGenerating(false);
        showNotice('success', `"${currentDraft.title}" (${currentDraft.pagesWritten} pages) was written! Review, edit any chapter or artwork below, then click Publish when ready.`);
      }, 650);
    } catch (err) {
      console.error('[AiBookStudio] generation error:', err);
      showNotice('error', err.message || 'AI generation failed.');
      setIsGenerating(false);
      await loadAll();
    }
  };

  // ==========================================
  // 2. PRE-PUBLISH EDITORIAL ACTIONS
  // ==========================================
  const getEditableItems = (draft) => {
    if (!draft) return [];
    if (draft.bookFormat === 'picture_book') {
      return draft.chapters?.[0]?.pages || [];
    }
    return draft.chapters || [];
  };

  const handleSaveDraftEdits = async (draftToSave = editingDraft, silent = false) => {
    if (!draftToSave) return null;
    setIsSavingDraft(true);
    try {
      const res = await fetch(`/api/ai-books/drafts/${encodeURIComponent(draftToSave.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft: draftToSave })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save draft');
      setEditingDraft(data.draft);
      setDrafts(prev => {
        const idx = prev.findIndex(d => d.id === data.draft.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = data.draft;
          return next;
        }
        return [data.draft, ...prev];
      });
      if (!silent) showNotice('success', 'All editorial changes saved to Draft!');
      return data.draft;
    } catch (err) {
      showNotice('error', err.message || 'Could not save draft edits.');
      return null;
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handlePublishDraft = async (draftTarget = editingDraft) => {
    if (!draftTarget) return;
    setIsPublishing(true);
    try {
      // Save latest admin edits first if publishing from editor
      const latest = (editingDraft && editingDraft.id === draftTarget.id)
        ? (await handleSaveDraftEdits(editingDraft, true)) || editingDraft
        : draftTarget;

      const res = await fetch(`/api/ai-books/drafts/${encodeURIComponent(latest.id)}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft: latest })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to publish book');

      if (onBookPublished && data.story) {
        await onBookPublished(data.story);
      }
      if (addAuditLog) {
        addAuditLog('AI Book Published Live', `${data.story?.title || latest.title}`);
      }

      if (editingDraft?.id === latest.id) {
        setEditingDraft(data.draft);
      }
      await loadAll();
      showNotice('success', `🚀 "${data.story?.title}" is now LIVE in Avora Library!`);
    } catch (err) {
      showNotice('error', err.message || 'Failed to publish book.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleDeleteDraft = async (draftId, title) => {
    if (!confirm(`Delete AI draft "${title}"? This removes the draft (any already-published story stays in Stories & Originals).`)) return;
    try {
      await fetch(`/api/ai-books/drafts/${encodeURIComponent(draftId)}`, { method: 'DELETE' });
      if (editingDraft?.id === draftId) setEditingDraft(null);
      setDrafts(prev => prev.filter(d => d.id !== draftId));
      showNotice('info', `Deleted draft "${title}".`);
    } catch (err) {
      showNotice('error', 'Could not delete draft.');
    }
  };

  const handleRegenerateArtwork = async ({ kind, pageNumber, imagePrompt, sceneCaption }) => {
    if (!editingDraft) return;
    setIsRegeneratingImg(true);
    try {
      // Persist current draft first so we don't lose unsaved text edits
      await handleSaveDraftEdits(editingDraft, true);

      const res = await fetch('/api/ai-books/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate-image',
          draftId: editingDraft.id,
          kind,
          pageNumber,
          imagePrompt,
          sceneCaption
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Artwork generation failed');

      setEditingDraft(data.draft);
      setDrafts(prev => prev.map(d => d.id === data.draft.id ? data.draft : d));
      showNotice('success', `${kind === 'cover' ? 'Book Cover' : `Page ${pageNumber} Illustration`} regenerated via ${data.artwork?.providerUsed}!`);
    } catch (err) {
      showNotice('error', err.message || 'Could not regenerate artwork.');
    } finally {
      setIsRegeneratingImg(false);
    }
  };

  const handleUploadCustomImage = async (file, kind, pageIdx = 0) => {
    if (!file || !editingDraft) return;
    try {
      const processedDataUrl = await processImageFile(file, kind === 'cover' ? 900 : 1200, 0.86);
      if (kind === 'cover') {
        setEditingDraft(prev => ({ ...prev, cover: processedDataUrl }));
      } else if (editingDraft.bookFormat === 'picture_book') {
        setEditingDraft(prev => {
          const ch0 = prev.chapters?.[0] ? { ...prev.chapters[0] } : { id: 101, number: 1, title: prev.title, pages: [] };
          const pages = [...(ch0.pages || [])];
          if (pages[pageIdx]) pages[pageIdx] = { ...pages[pageIdx], image: processedDataUrl };
          ch0.pages = pages;
          return { ...prev, chapters: [ch0] };
        });
      } else {
        setEditingDraft(prev => {
          const chs = [...(prev.chapters || [])];
          if (chs[pageIdx]) chs[pageIdx] = { ...chs[pageIdx], illustration: processedDataUrl };
          return { ...prev, chapters: chs };
        });
      }
      showNotice('success', 'Custom image uploaded! Click "Save Draft" to persist.');
    } catch (err) {
      showNotice('error', 'Image upload failed. Please try a JPG or PNG under 5MB.');
    }
  };

  const handleAiRewriteSection = async () => {
    if (!editingDraft || !rewriteInstruction.trim()) {
      showNotice('error', 'Type an editorial instruction first (e.g., "Make this scene more suspenseful").');
      return;
    }
    setIsRewritingPage(true);
    try {
      await handleSaveDraftEdits(editingDraft, true);
      const pageNumber = selectedPageIdx + 1;
      const res = await fetch('/api/ai-books/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rewrite-section',
          draftId: editingDraft.id,
          pageNumber,
          instruction: rewriteInstruction.trim()
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'AI rewrite failed');
      setEditingDraft(data.draft);
      setRewriteInstruction('');
      showNotice('success', `Page ${pageNumber} rewritten via ${data.providerUsed}! Review the updated prose below.`);
    } catch (err) {
      showNotice('error', err.message || 'AI rewrite failed.');
    } finally {
      setIsRewritingPage(false);
    }
  };

  // Mutators for Chapter/Page list inside Editor
  const updateNovelChapterField = (idx, field, value) => {
    setEditingDraft(prev => {
      const chs = [...(prev.chapters || [])];
      if (!chs[idx]) return prev;
      chs[idx] = { ...chs[idx], [field]: value };
      return { ...prev, chapters: chs };
    });
  };

  const updateNovelChapterText = (idx, fullText) => {
    const rawParas = fullText.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
    setEditingDraft(prev => {
      const chs = [...(prev.chapters || [])];
      if (!chs[idx]) return prev;
      chs[idx] = {
        ...chs[idx],
        paragraphs: rawParas.map((text, pIdx) => ({
          id: (idx + 1) * 100 + pIdx + 1,
          text,
          comments: []
        }))
      };
      return { ...prev, chapters: chs };
    });
  };

  const updatePicturePageField = (idx, field, value) => {
    setEditingDraft(prev => {
      const ch0 = prev.chapters?.[0] ? { ...prev.chapters[0] } : { id: 101, number: 1, title: prev.title, pages: [] };
      const pages = [...(ch0.pages || [])];
      if (!pages[idx]) return prev;
      pages[idx] = { ...pages[idx], [field]: value };
      ch0.pages = pages;
      return { ...prev, chapters: [ch0] };
    });
  };

  const handleAddPageToDraft = () => {
    if (!editingDraft) return;
    if (editingDraft.bookFormat === 'picture_book') {
      setEditingDraft(prev => {
        const ch0 = prev.chapters?.[0] ? { ...prev.chapters[0] } : { id: 101, number: 1, title: prev.title, pages: [] };
        const nextNum = (ch0.pages?.length || 0) + 1;
        const nextPages = [
          ...(ch0.pages || []),
          {
            pageNumber: nextNum,
            title: `New Scene ${nextNum}`,
            caption: `Page ${nextNum}`,
            text: 'Write the story text for this new illustrated page...',
            moral: '',
            image: prev.cover || '',
            imagePrompt: `${prev.artStyle || 'Storybook'} illustration for page ${nextNum} of "${prev.title}"`
          }
        ];
        ch0.pages = nextPages;
        setSelectedPageIdx(nextPages.length - 1);
        return { ...prev, targetPages: nextPages.length, pagesWritten: nextPages.length, chapters: [ch0] };
      });
    } else {
      setEditingDraft(prev => {
        const nextNum = (prev.chapters?.length || 0) + 1;
        const nextChapters = [
          ...(prev.chapters || []),
          {
            id: 100 + nextNum,
            number: nextNum,
            title: `Chapter ${nextNum}`,
            illustration: '',
            illustrationCaption: '',
            imagePrompt: `${prev.artStyle || 'Editorial'} illustration for chapter ${nextNum} of "${prev.title}"`,
            publishedAt: new Date().toISOString().split('T')[0],
            reads: 0,
            votes: 0,
            paragraphs: [{ id: nextNum * 100 + 1, text: 'Write the opening paragraph for this new chapter...', comments: [] }]
          }
        ];
        setSelectedPageIdx(nextChapters.length - 1);
        return { ...prev, targetPages: nextChapters.length, pagesWritten: nextChapters.length, chapters: nextChapters };
      });
    }
  };

  const handleMovePage = (idx, dir) => {
    if (!editingDraft) return;
    const swapIdx = idx + dir;
    if (editingDraft.bookFormat === 'picture_book') {
      const pages = [...(editingDraft.chapters?.[0]?.pages || [])];
      if (swapIdx < 0 || swapIdx >= pages.length) return;
      [pages[idx], pages[swapIdx]] = [pages[swapIdx], pages[idx]];
      const renumbered = pages.map((p, i) => ({ ...p, pageNumber: i + 1 }));
      setEditingDraft(prev => ({
        ...prev,
        chapters: [{ ...prev.chapters[0], pages: renumbered }]
      }));
      setSelectedPageIdx(swapIdx);
    } else {
      const chs = [...(editingDraft.chapters || [])];
      if (swapIdx < 0 || swapIdx >= chs.length) return;
      [chs[idx], chs[swapIdx]] = [chs[swapIdx], chs[idx]];
      const renumbered = chs.map((c, i) => ({ ...c, number: i + 1 }));
      setEditingDraft(prev => ({ ...prev, chapters: renumbered }));
      setSelectedPageIdx(swapIdx);
    }
  };

  const handleDeletePage = (idx) => {
    if (!editingDraft) return;
    const items = getEditableItems(editingDraft);
    if (items.length <= 1) {
      showNotice('error', 'A book must have at least 1 page.');
      return;
    }
    if (editingDraft.bookFormat === 'picture_book') {
      const nextPages = items.filter((_, i) => i !== idx).map((p, i) => ({ ...p, pageNumber: i + 1 }));
      setEditingDraft(prev => ({
        ...prev,
        pagesWritten: nextPages.length,
        chapters: [{ ...prev.chapters[0], pages: nextPages }]
      }));
      setSelectedPageIdx(Math.max(0, idx - 1));
    } else {
      const nextChs = items.filter((_, i) => i !== idx).map((c, i) => ({ ...c, number: i + 1 }));
      setEditingDraft(prev => ({
        ...prev,
        pagesWritten: nextChs.length,
        chapters: nextChs
      }));
      setSelectedPageIdx(Math.max(0, idx - 1));
    }
  };

  // ==========================================
  // 3. SAVE AI ENGINE CONFIGURATION & QUEUE
  // ==========================================
  const handleSaveConfig = async (overrideCfg = null) => {
    setConfigSaving(true);
    try {
      const payload = overrideCfg || {
        ...config,
        openaiApiKey: openaiKeyInput,
        geminiApiKey: geminiKeyInput
      };
      const res = await fetch('/api/ai-books/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: payload })
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Failed to save AI config');
      setConfig(data.config);
      setProviders(data.providers);
      setOpenaiKeyInput(data.config.openaiApiKey || '');
      setGeminiKeyInput(data.config.geminiApiKey || '');
      if (onKillSwitchChange) onKillSwitchChange(Boolean(data.config.aiEnabled));
      if (addAuditLog) addAuditLog('AI Book Studio Config Updated', `LLM: ${data.providers?.llm}, Image: ${data.providers?.image}`);
      showNotice('success', 'AI Engine Configuration & Kill Switch saved!');
    } catch (err) {
      showNotice('error', err.message || 'Could not save AI config.');
    } finally {
      setConfigSaving(false);
    }
  };

  const handleAddQueuePrompt = async () => {
    if (!newQueueItem.prompt.trim()) {
      showNotice('error', 'Enter a prompt to add to the rotating queue.');
      return;
    }
    const item = {
      ...newQueueItem,
      id: `q_${Date.now()}`,
      targetPages: Math.max(20, Math.min(30, Number(newQueueItem.targetPages) || 24))
    };
    const nextQueue = [...(config?.promptQueue || []), item];
    const nextCfg = { ...config, promptQueue: nextQueue };
    setConfig(nextCfg);
    setNewQueueItem({
      title: '',
      prompt: '',
      genre: 'Fantasy',
      bookFormat: 'novel',
      targetPages: 24,
      ageRating: '13+',
      artStyle: 'Cinematic Editorial Book Art'
    });
    await handleSaveConfig(nextCfg);
  };

  const handleRemoveQueuePrompt = async (qid) => {
    const nextQueue = (config?.promptQueue || []).filter(q => q.id !== qid);
    const nextCfg = { ...config, promptQueue: nextQueue };
    setConfig(nextCfg);
    await handleSaveConfig(nextCfg);
  };

  const handleRunQueueItemNow = async (item) => {
    setSubTab('generate');
    const payload = {
      prompt: item.prompt,
      customTitle: item.title || '',
      authorName: config?.defaultAuthorName || 'Avora Studio AI',
      genre: item.genre || 'Fantasy',
      bookFormat: item.bookFormat || 'novel',
      targetPages: item.targetPages || 24,
      ageRating: item.ageRating || '13+',
      tone: 'Atmospheric & Page-Turning',
      artStyle: item.artStyle || config?.defaultArtStyle || 'Cinematic Editorial Book Art',
      illustrationDensity: item.bookFormat === 'picture_book' ? 'every_page' : 'key_scenes'
    };
    setGenForm(payload);
    await fetch('/api/ai-books/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'mark-auto-run' })
    }).catch(() => {});
    await runFullBookGeneration(payload);
  };

  // ==========================================
  // RENDER
  // ==========================================
  if (loadingInit) {
    return (
      <div className="mt-8 p-12 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-3 text-sm font-bold text-slate-500">
        <RefreshCw className="w-5 h-5 animate-spin text-brand-500" />
        <span>Loading Avora AI Book Studio...</span>
      </div>
    );
  }

  const editableItems = getEditableItems(editingDraft);
  const activeItem = editableItems[selectedPageIdx] || editableItems[0] || null;

  return (
    <div className="mt-6 space-y-6">
      {/* HERO HEADER & LIVE ENGINE TELEMETRY */}
      <div className="p-6 rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-purple-950 text-white border border-purple-500/30 shadow-xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 text-[11px] font-black uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" /> Autonomous AI Book Studio
              </span>
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black border ${
                config?.aiEnabled !== false
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                  : 'bg-rose-500/20 text-rose-300 border-rose-400/40'
              }`}>
                <Power className="w-3 h-3" />
                {config?.aiEnabled !== false ? 'AI Engine Active' : 'Paused (Kill Switch)'}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
              AI Long-Form Book Author &amp; Artwork Publisher
            </h2>
            <p className="text-xs sm:text-sm text-indigo-200/90 max-w-2xl">
              Generate complete <strong>20–30 page</strong> illustrated novels or picture books from any Admin prompt, complete with bespoke cover artwork and scene illustrations. Every book opens in the <strong>Pre-Publish Editorial Studio</strong> so you can edit text, rewrite pages, or swap illustrations before publishing live.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 shrink-0 text-xs">
            <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15">
              <div className="text-[10px] uppercase tracking-wider text-indigo-200 font-bold flex items-center gap-1">
                <Cpu className="w-3 h-3 text-amber-300" /> Writer Engine
              </div>
              <div className="font-black text-white mt-0.5 truncate max-w-[170px]">
                {providers?.llm === 'openai' ? `OpenAI ${providers.openaiModel}`
                  : providers?.llm === 'gemini' ? `Gemini ${providers.geminiModel}`
                  : 'Built-in Studio (No Key)'}
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15">
              <div className="text-[10px] uppercase tracking-wider text-indigo-200 font-bold flex items-center gap-1">
                <Palette className="w-3 h-3 text-pink-300" /> Artwork Engine
              </div>
              <div className="font-black text-white mt-0.5 truncate max-w-[170px]">
                {providers?.image === 'dalle3' ? 'OpenAI DALL-E 3'
                  : providers?.image === 'gemini_imagen' ? 'Google Imagen 3'
                  : 'Bespoke SVG Studio'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* NOTIFICATION BANNER */}
      {bannerNotice && (
        <div className={`p-4 rounded-2xl border flex items-center justify-between gap-3 text-xs sm:text-sm font-bold animate-in fade-in duration-200 ${
          bannerNotice.type === 'success'
            ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
            : bannerNotice.type === 'error'
            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            : 'bg-blue-50 dark:bg-blue-950/50 border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-200'
        }`}>
          <div className="flex items-center gap-2">
            {bannerNotice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            <span>{bannerNotice.text}</span>
          </div>
          <button onClick={() => setBannerNotice(null)} className="p-1 rounded-lg hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STUDIO SUB-NAVIGATION */}
      <div className="flex flex-wrap items-center gap-2 p-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <button
          onClick={() => setSubTab('generate')}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
            subTab === 'generate'
              ? 'bg-gradient-to-r from-brand-500 to-purple-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Wand2 className="w-4 h-4" />
          <span>1. Prompt &amp; Write Book (20–30p)</span>
        </button>

        <button
          onClick={() => setSubTab('drafts')}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
            subTab === 'drafts'
              ? 'bg-gradient-to-r from-brand-500 to-purple-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Edit3 className="w-4 h-4" />
          <span>2. Drafts &amp; Pre-Publish Editor ({drafts.length})</span>
        </button>

        <button
          onClick={() => setSubTab('queue')}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
            subTab === 'queue'
              ? 'bg-gradient-to-r from-brand-500 to-purple-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ListChecks className="w-4 h-4" />
          <span>3. Auto-Prompt Queue ({config?.promptQueue?.length || 0})</span>
        </button>

        <button
          onClick={() => setSubTab('config')}
          className={`px-4 py-2.5 rounded-xl text-xs font-extrabold flex items-center gap-2 transition-all cursor-pointer ${
            subTab === 'config'
              ? 'bg-gradient-to-r from-brand-500 to-purple-600 text-white shadow-md'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Settings className="w-4 h-4" />
          <span>4. AI Configuration &amp; Kill Switch</span>
        </button>
      </div>

      {/* ======================================================== */}
      {/* SUB-TAB 1: PROMPT & GENERATE FULL 20-30 PAGE BOOK        */}
      {/* ======================================================== */}
      {subTab === 'generate' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white dark:bg-slate-900 p-6 sm:p-7 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-brand-500" />
                  <span>Admin Book Prompt Studio</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Describe your book idea, characters, setting, or moral. The AI writes 20–30 pages and generates custom artwork, then hands it to you to edit before publishing.
                </p>
              </div>
            </div>

            {/* Quick Inspiration Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">1-Click Prompt Presets:</span>
              <div className="flex flex-wrap gap-2">
                {PROMPT_PRESETS.map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setGenForm(prev => ({
                      ...prev,
                      prompt: preset.prompt,
                      customTitle: preset.title,
                      genre: preset.genre,
                      bookFormat: preset.bookFormat,
                      targetPages: preset.targetPages,
                      ageRating: preset.ageRating,
                      tone: preset.tone,
                      artStyle: preset.artStyle,
                      illustrationDensity: preset.illustrationDensity
                    }))}
                    className="px-3 py-1.5 rounded-full text-xs font-bold bg-slate-100 dark:bg-slate-800 hover:bg-brand-500 hover:text-white text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Main Prompt Input */}
            <div className="space-y-1.5">
              <label className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center justify-between">
                <span>Book Prompt / Story Premise *</span>
                <span className="text-[11px] font-medium text-slate-400">{genForm.prompt.length} chars</span>
              </label>
              <textarea
                rows={5}
                disabled={isGenerating}
                value={genForm.prompt}
                onChange={(e) => setGenForm(prev => ({ ...prev, prompt: e.target.value }))}
                placeholder="Example: Write a 24-page magical fantasy novel about a young girl who discovers an abandoned observatory where every telescope shows a different century, and she must rescue her missing brother trapped in the year 1889..."
                className="w-full p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-500 outline-none resize-y"
              />
            </div>

            {/* Format & Page Length Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700 dark:text-slate-200">Book Format</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setGenForm(prev => ({ ...prev, bookFormat: 'novel', illustrationDensity: 'key_scenes' }))}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      genForm.bookFormat === 'novel'
                        ? 'bg-brand-50 dark:bg-brand-950/40 border-brand-500 text-brand-700 dark:text-brand-300 ring-1 ring-brand-500'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-black text-xs">📖 Illustrated Novel</div>
                    <div className="text-[10px] opacity-80 mt-0.5">20–30 full chapters + artwork</div>
                  </button>
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setGenForm(prev => ({ ...prev, bookFormat: 'picture_book', illustrationDensity: 'every_page' }))}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      genForm.bookFormat === 'picture_book'
                        ? 'bg-brand-50 dark:bg-brand-950/40 border-brand-500 text-brand-700 dark:text-brand-300 ring-1 ring-brand-500'
                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="font-black text-xs">🎨 Picture Book</div>
                    <div className="text-[10px] opacity-80 mt-0.5">20–30 full illustrated spreads</div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center justify-between">
                  <span>Book Length (Pages / Chapters)</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-brand-500 text-white font-black text-xs">
                    {genForm.targetPages} Pages
                  </span>
                </label>
                <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2">
                  <input
                    type="range"
                    min={20}
                    max={30}
                    step={1}
                    disabled={isGenerating}
                    value={genForm.targetPages}
                    onChange={(e) => setGenForm(prev => ({ ...prev, targetPages: Number(e.target.value) }))}
                    className="w-full accent-brand-500 cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-bold text-slate-400">
                    <span>20 pages (Large)</span>
                    <span>25 pages</span>
                    <span>30 pages (Epic)</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Metadata & Creative Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Custom Title (Optional)</label>
                <input
                  type="text"
                  disabled={isGenerating}
                  value={genForm.customTitle}
                  onChange={(e) => setGenForm(prev => ({ ...prev, customTitle: e.target.value }))}
                  placeholder="Leave blank for AI title"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Author Pen Name</label>
                <input
                  type="text"
                  disabled={isGenerating}
                  value={genForm.authorName}
                  onChange={(e) => setGenForm(prev => ({ ...prev, authorName: e.target.value }))}
                  placeholder="Avora Studio AI"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Genre</label>
                <select
                  disabled={isGenerating}
                  value={genForm.genre}
                  onChange={(e) => setGenForm(prev => ({ ...prev, genre: e.target.value }))}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  {(genres.length > 0 ? genres : [{ name: 'Fantasy' }, { name: 'Science Fiction' }, { name: 'Romance' }, { name: 'Mystery' }, { name: 'Adventure' }, { name: 'Kids Books' }, { name: 'Fairy Tales & Fables' }, { name: 'Educational Stories' }]).map((g, i) => (
                    <option key={i} value={g.name}>{g.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Age Rating</label>
                <select
                  disabled={isGenerating}
                  value={genForm.ageRating}
                  onChange={(e) => setGenForm(prev => ({ ...prev, ageRating: e.target.value }))}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  <option value="3+">3+ (Kids &amp; Early Readers)</option>
                  <option value="7+">7+ (Middle Grade / All Ages)</option>
                  <option value="13+">13+ (Teen &amp; Young Adult)</option>
                  <option value="16+">16+ (New Adult)</option>
                  <option value="18+">18+ (Mature)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Writing Tone</label>
                <select
                  disabled={isGenerating}
                  value={genForm.tone}
                  onChange={(e) => setGenForm(prev => ({ ...prev, tone: e.target.value }))}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  {WRITING_TONES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Illustration Art Style</label>
                <select
                  disabled={isGenerating}
                  value={genForm.artStyle}
                  onChange={(e) => setGenForm(prev => ({ ...prev, artStyle: e.target.value }))}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-900 dark:text-white outline-none cursor-pointer"
                >
                  {ART_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>

            {/* Illustration Density */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Artwork &amp; Illustration Generation</label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { id: 'key_scenes', label: 'Cover + Key Scenes (~8 art)', desc: 'Cover + opening, every 4th page & finale' },
                  { id: 'every_page', label: 'Every Single Page (20–30 art)', desc: 'Unique bespoke artwork for every page' },
                  { id: 'cover_only', label: 'Bespoke Cover Only', desc: 'Fastest; add chapter art manually later' }
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isGenerating}
                    onClick={() => setGenForm(prev => ({ ...prev, illustrationDensity: opt.id }))}
                    className={`p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      genForm.illustrationDensity === opt.id
                        ? 'bg-purple-50 dark:bg-purple-950/40 border-purple-500 text-purple-700 dark:text-purple-200'
                        : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-black">{opt.label}</div>
                    <div className="text-[10px] opacity-75 mt-0.5">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Launch Button */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={isGenerating || config?.aiEnabled === false}
                onClick={() => runFullBookGeneration(genForm)}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl bg-gradient-to-r from-brand-500 via-orange-500 to-purple-600 hover:brightness-110 text-white font-black text-sm shadow-lg shadow-brand-500/25 transition-all disabled:opacity-50 cursor-pointer"
              >
                {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                <span>{isGenerating ? 'Writing Book & Artwork...' : `Write ${genForm.targetPages}-Page Book as Draft`}</span>
              </button>

              {isGenerating && (
                <button
                  type="button"
                  onClick={() => { cancelGenRef.current = true; }}
                  className="px-4 py-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 border border-rose-500/30 text-xs font-bold cursor-pointer"
                >
                  Stop &amp; Keep Written Pages
                </button>
              )}

              <span className="text-[11px] text-slate-400 font-medium">
                Saved to Draft Review first — never published until you approve!
              </span>
            </div>
          </div>

          {/* RIGHT COLUMN: LIVE GENERATION CONSOLE & PACKAGE SUMMARY */}
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
              <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-purple-500" />
                <span>{isGenerating || genProgress.percent > 0 ? 'Live Studio Console' : 'What AI Book Studio Produces'}</span>
              </h4>

              {isGenerating || genProgress.percent > 0 ? (
                <div className="space-y-4">
                  {genProgress.coverUrl && (
                    <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <img src={genProgress.coverUrl} alt="Generated Cover" className="w-16 h-22 object-cover rounded-xl shadow-md shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 dark:text-white line-clamp-2">{genProgress.title}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                          {genProgress.pagesWritten} / {genProgress.totalPages} pages • {genProgress.wordCount.toLocaleString()} words
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-brand-600 dark:text-brand-400 truncate pr-2">{genProgress.step}</span>
                      <span className="font-black">{genProgress.percent}%</span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-brand-500 to-purple-500 transition-all duration-300"
                        style={{ width: `${genProgress.percent}%` }}
                      />
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-slate-950 text-emerald-300 font-mono text-[11px] max-h-60 overflow-y-auto space-y-1">
                    {genProgress.logs.map((line, i) => (
                      <div key={i} className="leading-relaxed">{line}</div>
                    ))}
                  </div>
                </div>
              ) : (
                <ul className="space-y-3 text-xs text-slate-600 dark:text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-brand-500/15 text-brand-600 dark:text-brand-400 font-black flex items-center justify-center shrink-0">1</span>
                    <span><strong>Complete 20–30 Page Manuscript:</strong> Structured 4-act arc, character cast, vivid chapters or storybook spreads, and SEO metadata.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-400 font-black flex items-center justify-center shrink-0">2</span>
                    <span><strong>Bespoke Cover &amp; Scene Artwork:</strong> Uses DALL-E 3 / Gemini Imagen when configured, or Avora’s built-in Bespoke Artwork Studio (zero API key needed), persisted directly in MySQL.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-black flex items-center justify-center shrink-0">3</span>
                    <span><strong>Full Pre-Publish Admin Editorial Control:</strong> Edit any word, reorder/add/delete pages, ask AI to rewrite a chapter, regenerate or upload custom artwork, preview, and publish with 1 click.</span>
                  </li>
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SUB-TAB 2: DRAFTS LIST & PRE-PUBLISH EDITORIAL STUDIO    */}
      {/* ======================================================== */}
      {subTab === 'drafts' && (
        editingDraft ? (
          /* FULL PRE-PUBLISH BOOK EDITOR */
          <div className="space-y-4">
            {/* Sticky Editorial Action Bar */}
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingDraft(null);
                    setPreviewMode(false);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" /> All Drafts
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-black text-sm sm:text-base text-slate-900 dark:text-white truncate max-w-xs sm:max-w-md">
                      {editingDraft.title}
                    </h3>
                    <span className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                      editingDraft.status === 'published'
                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                    }`}>
                      {editingDraft.status === 'published' ? 'Published Live' : 'Draft • Ready to Edit'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {editableItems.length} pages • {(editingDraft.wordCount || 0).toLocaleString()} words • Format: {editingDraft.bookFormat === 'picture_book' ? 'Illustrated Picture Book' : 'Illustrated Novel'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setPreviewMode(!previewMode)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer transition-all ${
                    previewMode
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{previewMode ? 'Back to Editor' : 'Reader Preview'}</span>
                </button>

                <button
                  type="button"
                  disabled={isSavingDraft}
                  onClick={() => handleSaveDraftEdits(editingDraft, false)}
                  className="px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingDraft ? 'Saving...' : 'Save Draft'}</span>
                </button>

                <button
                  type="button"
                  disabled={isPublishing}
                  onClick={() => handlePublishDraft(editingDraft)}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:brightness-110 text-white text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-500/20 cursor-pointer disabled:opacity-50"
                >
                  {isPublishing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>{editingDraft.status === 'published' ? 'Update Live Book' : 'Publish Book Live'}</span>
                </button>

                {editingDraft.publishedSlug && (
                  <Link
                    href={`/read/${editingDraft.publishedSlug}`}
                    target="_blank"
                    className="px-3.5 py-2 rounded-xl bg-brand-500/15 text-brand-600 dark:text-brand-400 border border-brand-500/30 text-xs font-bold flex items-center gap-1 hover:bg-brand-500 hover:text-white transition-all"
                  >
                    <span>Read Live</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>

            {previewMode ? (
              /* READER PREVIEW MODE */
              <div className="bg-[#faf5eb] dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-10 max-w-4xl mx-auto space-y-6 shadow-xl">
                <div className="flex flex-col sm:flex-row items-center gap-6 pb-6 border-b border-slate-300/60 dark:border-slate-800">
                  {editingDraft.cover && (
                    <img src={editingDraft.cover} alt={editingDraft.title} className="w-36 h-48 object-cover rounded-2xl shadow-lg shrink-0" />
                  )}
                  <div className="space-y-2 text-center sm:text-left">
                    <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-brand-500/15 text-brand-700 dark:text-brand-400">
                      Pre-Publish Reader Preview • {editingDraft.genre} • {editingDraft.ageRating}
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-black">{editingDraft.title}</h2>
                    <p className="text-xs font-bold opacity-70">By {editingDraft.author}</p>
                    <p className="text-sm opacity-85 leading-relaxed">{editingDraft.description}</p>
                  </div>
                </div>

                {activeItem && (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase text-brand-600 dark:text-brand-400">
                        Page {selectedPageIdx + 1} of {editableItems.length}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          disabled={selectedPageIdx === 0}
                          onClick={() => setSelectedPageIdx(i => Math.max(0, i - 1))}
                          className="px-3 py-1.5 rounded-xl bg-black/10 dark:bg-white/10 text-xs font-bold disabled:opacity-30 cursor-pointer"
                        >
                          ← Prev Page
                        </button>
                        <button
                          disabled={selectedPageIdx >= editableItems.length - 1}
                          onClick={() => setSelectedPageIdx(i => Math.min(editableItems.length - 1, i + 1))}
                          className="px-3 py-1.5 rounded-xl bg-brand-500 text-white text-xs font-bold disabled:opacity-30 cursor-pointer"
                        >
                          Next Page →
                        </button>
                      </div>
                    </div>

                    <h3 className="text-2xl font-black font-serif text-center">{activeItem.title}</h3>

                    {(activeItem.image || activeItem.illustration) && (
                      <div className="text-center">
                        <img
                          src={activeItem.image || activeItem.illustration}
                          alt={activeItem.caption || activeItem.title}
                          className="max-h-[420px] mx-auto rounded-2xl shadow-lg object-contain"
                        />
                        {(activeItem.caption || activeItem.illustrationCaption) && (
                          <p className="text-xs italic opacity-70 mt-2">{activeItem.caption || activeItem.illustrationCaption}</p>
                        )}
                      </div>
                    )}

                    {editingDraft.bookFormat === 'picture_book' ? (
                      <div className="space-y-4">
                        <p className="text-lg font-serif leading-relaxed">{activeItem.text}</p>
                        {activeItem.moral && (
                          <div className="p-4 rounded-2xl bg-amber-100/80 dark:bg-amber-950/50 border border-amber-300/60 text-sm font-bold">
                            🌟 Story Moral: {activeItem.moral}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-4 font-serif text-base sm:text-lg leading-relaxed">
                        {(activeItem.paragraphs || []).map((p, idx) => (
                          <p key={idx} className={p.text?.startsWith('>') ? 'border-l-4 border-brand-500 pl-4 italic' : p.text?.startsWith('##') ? 'text-xl font-black font-sans pt-2' : ''}>
                            {p.text?.replace(/^##\s*/, '').replace(/^>\s*/, '')}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* TWO-COLUMN ADMIN EDITORIAL STUDIO */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* LEFT COLUMN: COVER, METADATA & 20-30 PAGE NAVIGATOR */}
                <div className="lg:col-span-4 space-y-4">
                  {/* Cover Artwork Card */}
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">Book Cover Artwork</h4>
                      <label className="text-[11px] font-bold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1 cursor-pointer">
                        <Upload className="w-3 h-3" /> Upload Custom
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleUploadCustomImage(e.target.files?.[0], 'cover')}
                        />
                      </label>
                    </div>
                    <div className="aspect-[3/4] max-h-72 mx-auto rounded-2xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-slate-800">
                      {editingDraft.cover ? (
                        <img src={editingDraft.cover} alt={editingDraft.title} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">No Cover</div>
                      )}
                    </div>
                    <input
                      type="text"
                      value={editingDraft.coverPrompt || ''}
                      onChange={(e) => setEditingDraft(prev => ({ ...prev, coverPrompt: e.target.value }))}
                      placeholder="Cover image art prompt..."
                      className="w-full p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-900 dark:text-white outline-none"
                    />
                    <button
                      type="button"
                      disabled={isRegeneratingImg}
                      onClick={() => handleRegenerateArtwork({
                        kind: 'cover',
                        pageNumber: 0,
                        imagePrompt: editingDraft.coverPrompt || ''
                      })}
                      className="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isRegeneratingImg ? 'animate-spin' : ''}`} />
                      <span>{isRegeneratingImg ? 'Generating Artwork...' : 'Regenerate AI Cover'}</span>
                    </button>
                  </div>

                  {/* Book Metadata Editor */}
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">Book Metadata</h4>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500">Title</label>
                      <input
                        type="text"
                        value={editingDraft.title || ''}
                        onChange={(e) => setEditingDraft(prev => ({ ...prev, title: e.target.value }))}
                        className="w-full mt-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] font-bold text-slate-500">Author</label>
                        <input
                          type="text"
                          value={editingDraft.author || ''}
                          onChange={(e) => setEditingDraft(prev => ({ ...prev, author: e.target.value }))}
                          className="w-full mt-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-bold text-slate-500">Age Rating</label>
                        <select
                          value={editingDraft.ageRating || '13+'}
                          onChange={(e) => setEditingDraft(prev => ({ ...prev, ageRating: e.target.value }))}
                          className="w-full mt-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none"
                        >
                          <option value="3+">3+</option>
                          <option value="7+">7+</option>
                          <option value="13+">13+</option>
                          <option value="16+">16+</option>
                          <option value="18+">18+</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500">Synopsis / Description</label>
                      <textarea
                        rows={3}
                        value={editingDraft.description || ''}
                        onChange={(e) => setEditingDraft(prev => ({ ...prev, description: e.target.value }))}
                        className="w-full mt-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-500">Tags (comma separated)</label>
                      <input
                        type="text"
                        value={(editingDraft.tags || []).join(', ')}
                        onChange={(e) => setEditingDraft(prev => ({
                          ...prev,
                          tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean)
                        }))}
                        className="w-full mt-1 p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-4 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer font-bold">
                        <input
                          type="checkbox"
                          checked={editingDraft.isOriginal !== false}
                          onChange={(e) => setEditingDraft(prev => ({ ...prev, isOriginal: e.target.checked }))}
                          className="accent-brand-500"
                        />
                        <span>Avora Original</span>
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer font-bold">
                        <input
                          type="checkbox"
                          checked={Boolean(editingDraft.isEditorsPick)}
                          onChange={(e) => setEditingDraft(prev => ({ ...prev, isEditorsPick: e.target.checked }))}
                          className="accent-amber-500"
                        />
                        <span>Editor’s Pick</span>
                      </label>
                    </div>
                  </div>

                  {/* Page / Chapter Navigator */}
                  <div className="bg-white dark:bg-slate-900 p-4 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                        Pages / Chapters ({editableItems.length})
                      </h4>
                      <button
                        type="button"
                        onClick={handleAddPageToDraft}
                        className="px-2.5 py-1 rounded-lg bg-brand-500/15 hover:bg-brand-500 hover:text-white text-brand-600 dark:text-brand-400 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <Plus className="w-3 h-3" /> Add Page
                      </button>
                    </div>

                    <div className="max-h-96 overflow-y-auto space-y-1.5 pr-1">
                      {editableItems.map((item, idx) => {
                        const hasArt = Boolean(item.image || item.illustration);
                        const isSelected = idx === selectedPageIdx;
                        return (
                          <div
                            key={idx}
                            onClick={() => setSelectedPageIdx(idx)}
                            className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition-all ${
                              isSelected
                                ? 'bg-brand-50 dark:bg-brand-950/40 border-brand-500 text-brand-700 dark:text-brand-200'
                                : 'bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <div className="min-w-0 flex items-center gap-2">
                              <span className="w-6 h-6 rounded-lg bg-slate-900/10 dark:bg-white/10 text-[11px] font-black flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <div className="text-xs font-bold truncate">{item.title || `Page ${idx + 1}`}</div>
                                {hasArt && (
                                  <span className="text-[10px] text-purple-600 dark:text-purple-400 font-bold flex items-center gap-0.5">
                                    <ImageIcon className="w-2.5 h-2.5" /> Illustrated
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => handleMovePage(idx, -1)}
                                className="p-1 rounded hover:bg-black/10 disabled:opacity-25 cursor-pointer"
                                title="Move Up"
                              >
                                <ArrowUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === editableItems.length - 1}
                                onClick={() => handleMovePage(idx, 1)}
                                className="p-1 rounded hover:bg-black/10 disabled:opacity-25 cursor-pointer"
                                title="Move Down"
                              >
                                <ArrowDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeletePage(idx)}
                                className="p-1 rounded hover:bg-rose-500/20 text-rose-500 cursor-pointer"
                                title="Delete Page"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN: ACTIVE PAGE / CHAPTER CONTENT & ARTWORK EDITOR */}
                <div className="lg:col-span-8 space-y-4">
                  {activeItem ? (
                    <div className="bg-white dark:bg-slate-900 p-5 sm:p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-5 shadow-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                        <div>
                          <span className="text-[11px] font-black uppercase tracking-wider text-brand-500">
                            Editing Page {selectedPageIdx + 1} of {editableItems.length}
                          </span>
                          <h4 className="text-base font-black text-slate-900 dark:text-white">
                            {activeItem.title || `Page ${selectedPageIdx + 1}`}
                          </h4>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={selectedPageIdx === 0}
                            onClick={() => setSelectedPageIdx(i => Math.max(0, i - 1))}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold disabled:opacity-30 cursor-pointer"
                          >
                            ← Prev
                          </button>
                          <button
                            type="button"
                            disabled={selectedPageIdx >= editableItems.length - 1}
                            onClick={() => setSelectedPageIdx(i => Math.min(editableItems.length - 1, i + 1))}
                            className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold disabled:opacity-30 cursor-pointer"
                          >
                            Next →
                          </button>
                        </div>
                      </div>

                      {/* Page/Chapter Illustration Manager */}
                      <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-xs font-black text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                            <ImageIcon className="w-4 h-4 text-purple-500" />
                            <span>Page {selectedPageIdx + 1} Illustration</span>
                          </span>
                          <div className="flex items-center gap-2">
                            <label className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:border-brand-500">
                              <Upload className="w-3 h-3" /> Upload Image
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => handleUploadCustomImage(e.target.files?.[0], 'illustration', selectedPageIdx)}
                              />
                            </label>
                            {(activeItem.image || activeItem.illustration) && editingDraft.bookFormat !== 'picture_book' && (
                              <button
                                type="button"
                                onClick={() => updateNovelChapterField(selectedPageIdx, 'illustration', '')}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[11px] font-bold cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>

                        {(activeItem.image || activeItem.illustration) ? (
                          <div className="rounded-2xl overflow-hidden bg-slate-950 max-h-64 flex items-center justify-center border border-slate-200 dark:border-slate-800">
                            <img
                              src={activeItem.image || activeItem.illustration}
                              alt={activeItem.title}
                              className="max-h-64 w-auto object-contain"
                            />
                          </div>
                        ) : (
                          <div className="p-6 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-400">
                            No illustration on this chapter yet — enter an art prompt below and click Generate Illustration!
                          </div>
                        )}

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={activeItem.imagePrompt || ''}
                            onChange={(e) => editingDraft.bookFormat === 'picture_book'
                              ? updatePicturePageField(selectedPageIdx, 'imagePrompt', e.target.value)
                              : updateNovelChapterField(selectedPageIdx, 'imagePrompt', e.target.value)
                            }
                            placeholder="Describe the illustration you want for this page..."
                            className="flex-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
                          />
                          <button
                            type="button"
                            disabled={isRegeneratingImg}
                            onClick={() => handleRegenerateArtwork({
                              kind: 'illustration',
                              pageNumber: selectedPageIdx + 1,
                              imagePrompt: activeItem.imagePrompt || `${editingDraft.artStyle} scene for ${activeItem.title}`,
                              sceneCaption: activeItem.caption || activeItem.title
                            })}
                            className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${isRegeneratingImg ? 'animate-spin' : ''}`} />
                            <span>{(activeItem.image || activeItem.illustration) ? 'Regenerate Art' : 'Generate Art'}</span>
                          </button>
                        </div>
                      </div>

                      {/* AI Editorial Rewrite Bar */}
                      <div className="p-3.5 rounded-2xl bg-brand-50/70 dark:bg-brand-950/30 border border-brand-200 dark:border-brand-800/60 flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={rewriteInstruction}
                          onChange={(e) => setRewriteInstruction(e.target.value)}
                          placeholder='Ask AI to revise this page (e.g., "Make the ending more dramatic and add more dialogue")...'
                          className="flex-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
                        />
                        <button
                          type="button"
                          disabled={isRewritingPage}
                          onClick={handleAiRewriteSection}
                          className="px-4 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {isRewritingPage ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                          <span>AI Rewrite Page</span>
                        </button>
                      </div>

                      {/* Direct Manual Text Editing Fields */}
                      <div className="space-y-3">
                        <div>
                          <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                            {editingDraft.bookFormat === 'picture_book' ? 'Page Title' : 'Chapter / Page Title'}
                          </label>
                          <input
                            type="text"
                            value={activeItem.title || ''}
                            onChange={(e) => editingDraft.bookFormat === 'picture_book'
                              ? updatePicturePageField(selectedPageIdx, 'title', e.target.value)
                              : updateNovelChapterField(selectedPageIdx, 'title', e.target.value)
                            }
                            className="w-full mt-1 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none"
                          />
                        </div>

                        {editingDraft.bookFormat === 'picture_book' ? (
                          <>
                            <div>
                              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Page Caption</label>
                              <input
                                type="text"
                                value={activeItem.caption || ''}
                                onChange={(e) => updatePicturePageField(selectedPageIdx, 'caption', e.target.value)}
                                className="w-full mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Story Page Text</label>
                              <textarea
                                rows={7}
                                value={activeItem.text || ''}
                                onChange={(e) => updatePicturePageField(selectedPageIdx, 'text', e.target.value)}
                                className="w-full mt-1 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm leading-relaxed text-slate-900 dark:text-white outline-none font-serif"
                              />
                            </div>
                            <div>
                              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">Story Moral / Takeaway (Optional)</label>
                              <input
                                type="text"
                                value={activeItem.moral || ''}
                                onChange={(e) => updatePicturePageField(selectedPageIdx, 'moral', e.target.value)}
                                placeholder="Optional lesson or moral badge shown on this page"
                                className="w-full mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none"
                              />
                            </div>
                          </>
                        ) : (
                          <div>
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                Chapter Prose (Separate paragraphs with a blank line; supports ## headings &amp; &gt; quotes)
                              </label>
                              <span className="text-[11px] font-bold text-slate-400">
                                {(activeItem.paragraphs || []).reduce((acc, p) => acc + (p.text ? p.text.trim().split(/\s+/).length : 0), 0)} words
                              </span>
                            </div>
                            <textarea
                              rows={14}
                              value={(activeItem.paragraphs || []).map(p => p.text).join('\n\n')}
                              onChange={(e) => updateNovelChapterText(selectedPageIdx, e.target.value)}
                              className="w-full mt-1 p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 text-sm leading-relaxed text-slate-900 dark:text-white outline-none font-serif"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="p-10 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-400">
                      Select a page from the left sidebar or click "+ Add Page".
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* DRAFTS LIBRARY GRID */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-900 dark:text-white">
                AI Generated Books — Draft &amp; Editorial Queue ({drafts.length})
              </h3>
              <button
                type="button"
                onClick={() => setSubTab('generate')}
                className="px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Write New AI Book
              </button>
            </div>

            {drafts.length === 0 ? (
              <div className="p-12 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
                <BookOpen className="w-10 h-10 text-slate-300 dark:text-slate-700 mx-auto" />
                <h4 className="font-black text-base text-slate-800 dark:text-white">No AI Book Drafts Yet</h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Head to the Prompt Studio to generate your first 20–30 page illustrated book. Every book lands here so you can edit text and artwork before publishing live.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('generate')}
                  className="px-5 py-2.5 rounded-xl bg-brand-500 text-white text-xs font-black cursor-pointer"
                >
                  Open Prompt Studio →
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {drafts.map(d => (
                  <div
                    key={d.id}
                    className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-4 shadow-sm hover:shadow-md transition-all"
                  >
                    <div className="flex gap-4">
                      <div className="w-24 h-32 rounded-2xl overflow-hidden bg-slate-950 shrink-0 border border-slate-200 dark:border-slate-800">
                        {d.cover && <img src={d.cover} alt={d.title} className="w-full h-full object-cover" />}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                            d.status === 'published'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                          }`}>
                            {d.status === 'published' ? 'Published' : 'In Review'}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {d.bookFormat === 'picture_book' ? '🎨 Picture Book' : '📖 Novel'}
                          </span>
                        </div>
                        <h4 className="font-black text-sm text-slate-900 dark:text-white line-clamp-2">{d.title}</h4>
                        <p className="text-[11px] text-slate-500">By {d.author} • {d.genre} • {d.ageRating}</p>
                        <div className="flex items-center gap-3 text-[11px] font-bold text-slate-600 dark:text-slate-300 pt-1">
                          <span>📄 {d.pagesWritten || d.targetPages} pages</span>
                          <span>✍️ {(d.wordCount || 0).toLocaleString()} words</span>
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDraft(d);
                          setSelectedPageIdx(0);
                          setPreviewMode(false);
                        }}
                        className="flex-1 py-2 px-3 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit &amp; Review</span>
                      </button>

                      <button
                        type="button"
                        disabled={isPublishing}
                        onClick={() => handlePublishDraft(d)}
                        className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{d.status === 'published' ? 'Republish' : 'Publish'}</span>
                      </button>

                      {d.publishedSlug && (
                        <Link
                          href={`/read/${d.publishedSlug}`}
                          target="_blank"
                          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-brand-500 hover:text-white text-slate-600 dark:text-slate-300 transition-colors"
                          title="Read Live Book"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteDraft(d.id, d.title)}
                        className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-500 hover:text-white text-rose-500 transition-colors cursor-pointer"
                        title="Delete Draft"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      )}

      {/* ======================================================== */}
      {/* SUB-TAB 3: ROTATING PROMPT QUEUE & SCHEDULE CONTROLS     */}
      {/* ======================================================== */}
      {subTab === 'queue' && config && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">Rotating Book Prompt Queue</h3>
                <p className="text-xs text-slate-500">Queue 20–30 page book ideas for 1-click generation or scheduled drafting into your Editorial Review Queue.</p>
              </div>
            </div>

            <div className="space-y-3">
              {(config.promptQueue || []).map((item) => (
                <div key={item.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-black text-slate-900 dark:text-white">{item.title || 'Untitled Queue Prompt'}</h4>
                      <div className="flex items-center gap-2 text-[11px] font-bold text-slate-500 mt-0.5">
                        <span>{item.genre}</span>
                        <span>•</span>
                        <span>{item.bookFormat === 'picture_book' ? 'Picture Book' : 'Novel'}</span>
                        <span>•</span>
                        <span>{item.targetPages || 24} Pages</span>
                        <span>•</span>
                        <span>{item.ageRating || '13+'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isGenerating}
                        onClick={() => handleRunQueueItemNow(item)}
                        className="px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3 h-3" /> Generate Now
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveQueuePrompt(item.id)}
                        className="p-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-500 hover:bg-rose-500 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.prompt}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            {/* Schedule Controls */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4 text-xs">
              <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-brand-500" />
                <span>Automated Drafting Schedule</span>
              </h4>

              <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/60">
                <div>
                  <div className="font-bold text-slate-900 dark:text-white">Scheduled Auto-Drafting</div>
                  <div className="text-[11px] text-slate-500">Automatically drafts books from the queue for Admin review</div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(config.autoScheduleEnabled)}
                  onChange={(e) => setConfig(prev => ({ ...prev, autoScheduleEnabled: e.target.checked }))}
                  className="w-5 h-5 accent-brand-500 cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Interval (Hours)</label>
                  <input
                    type="number"
                    min={1}
                    max={72}
                    value={config.autoScheduleIntervalHours || 24}
                    onChange={(e) => setConfig(prev => ({ ...prev, autoScheduleIntervalHours: Number(e.target.value) }))}
                    className="w-full mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 dark:text-slate-300">Editorial Gate</label>
                  <select
                    value={config.autoPublishMode || 'draft_review'}
                    onChange={(e) => setConfig(prev => ({ ...prev, autoPublishMode: e.target.value }))}
                    className="w-full mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold outline-none"
                  >
                    <option value="draft_review">Save as Draft (Admin Edits First)</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                disabled={configSaving}
                onClick={() => handleSaveConfig()}
                className="w-full py-2.5 rounded-xl bg-slate-900 dark:bg-brand-500 text-white font-black cursor-pointer"
              >
                {configSaving ? 'Saving...' : 'Save Schedule Settings'}
              </button>
            </div>

            {/* Add New Queue Prompt */}
            <div className="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-3 text-xs">
              <h4 className="text-sm font-black text-slate-900 dark:text-white">+ Add Prompt to Queue</h4>
              <input
                type="text"
                placeholder="Working Book Title"
                value={newQueueItem.title}
                onChange={(e) => setNewQueueItem(prev => ({ ...prev, title: e.target.value }))}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none"
              />
              <textarea
                rows={3}
                placeholder="Book prompt / premise..."
                value={newQueueItem.prompt}
                onChange={(e) => setNewQueueItem(prev => ({ ...prev, prompt: e.target.value }))}
                className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newQueueItem.bookFormat}
                  onChange={(e) => setNewQueueItem(prev => ({ ...prev, bookFormat: e.target.value }))}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold"
                >
                  <option value="novel">Novel</option>
                  <option value="picture_book">Picture Book</option>
                </select>
                <input
                  type="number"
                  min={20}
                  max={30}
                  value={newQueueItem.targetPages}
                  onChange={(e) => setNewQueueItem(prev => ({ ...prev, targetPages: Number(e.target.value) }))}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold"
                />
                <input
                  type="text"
                  value={newQueueItem.genre}
                  onChange={(e) => setNewQueueItem(prev => ({ ...prev, genre: e.target.value }))}
                  className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold"
                />
              </div>
              <button
                type="button"
                onClick={handleAddQueuePrompt}
                className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black cursor-pointer"
              >
                Add to Rotating Queue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* SUB-TAB 4: AI PROVIDERS, API KEYS & MASTER KILL SWITCH   */}
      {/* ======================================================== */}
      {subTab === 'config' && config && (
        <div className="max-w-3xl bg-white dark:bg-slate-900 p-6 sm:p-8 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-6 text-xs">
          <div>
            <h3 className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Settings className="w-5 h-5 text-brand-500" />
              <span>AI Providers, Image Engine &amp; Master Kill Switch</span>
            </h3>
            <p className="text-slate-500 mt-1">
              Configure OpenAI (GPT-4o + DALL-E 3) or Google Gemini (2.5 Flash/Pro + Imagen 3) directly here — no code edits required. Even with zero API keys configured, Avora’s Built-In Studio Fallback writes full 20–30 page books with bespoke SVG covers &amp; scene artwork.
            </p>
          </div>

          {/* Master Kill Switch */}
          <div className={`p-4 rounded-2xl border flex items-center justify-between gap-4 ${
            config.aiEnabled
              ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
              : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
          }`}>
            <div>
              <div className="font-black text-sm flex items-center gap-2">
                <Power className="w-4 h-4" />
                <span>Master Kill Switch: AI_BOOK_STUDIO</span>
              </div>
              <p className="text-[11px] opacity-80 mt-0.5">
                Turn OFF to immediately disable all AI book writing and artwork generation across the platform. Strictly limited to creative book content — never touches payments, wallets, or user accounts.
              </p>
            </div>
            <input
              type="checkbox"
              checked={Boolean(config.aiEnabled)}
              onChange={(e) => setConfig(prev => ({ ...prev, aiEnabled: e.target.checked }))}
              className="w-6 h-6 accent-emerald-600 cursor-pointer shrink-0"
            />
          </div>

          {/* Provider Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="font-black text-slate-700 dark:text-slate-200">Primary LLM Book Writer</label>
              <select
                value={config.llmProvider || 'auto'}
                onChange={(e) => setConfig(prev => ({ ...prev, llmProvider: e.target.value }))}
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white outline-none"
              >
                <option value="auto">Auto (OpenAI → Gemini → Built-in Studio)</option>
                <option value="openai">OpenAI (GPT-4o / GPT-4o-mini)</option>
                <option value="gemini">Google Gemini (2.5 Flash / 2.5 Pro)</option>
                <option value="fallback">Built-in Studio Fallback (Zero API Key)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-black text-slate-700 dark:text-slate-200">Cover &amp; Illustration Engine</label>
              <select
                value={config.imageProvider || 'auto'}
                onChange={(e) => setConfig(prev => ({ ...prev, imageProvider: e.target.value }))}
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold text-slate-900 dark:text-white outline-none"
              >
                <option value="auto">Auto (DALL-E 3 → Imagen 3 → SVG Studio)</option>
                <option value="dalle3">OpenAI DALL-E 3 (PNG stored in MySQL)</option>
                <option value="gemini_imagen">Google Imagen 3 (PNG stored in MySQL)</option>
                <option value="svg_studio">Avora Bespoke Artwork Studio (SVG, Zero Key)</option>
              </select>
            </div>
          </div>

          {/* OpenAI Credentials */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-black text-sm flex items-center gap-1.5">
                <Key className="w-4 h-4 text-emerald-500" /> OpenAI Configuration (GPT-4o + DALL-E 3)
              </span>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                providers?.hasOpenAI ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                {providers?.hasOpenAI ? 'Connected' : 'Not Configured'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-500">OpenAI API Key</label>
                <input
                  type="password"
                  value={openaiKeyInput}
                  onChange={(e) => setOpenaiKeyInput(e.target.value)}
                  placeholder="sk-..."
                  className="w-full mt-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500">OpenAI Model</label>
                <select
                  value={config.openaiModel || 'gpt-4o'}
                  onChange={(e) => setConfig(prev => ({ ...prev, openaiModel: e.target.value }))}
                  className="w-full mt-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold outline-none"
                >
                  <option value="gpt-4o">gpt-4o (Best Literary Quality)</option>
                  <option value="gpt-4o-mini">gpt-4o-mini (Fast &amp; Economical)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Google Gemini Credentials */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-black text-sm flex items-center gap-1.5">
                <Key className="w-4 h-4 text-blue-500" /> Google Gemini Configuration (Gemini 2.5 + Imagen 3)
              </span>
              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                providers?.hasGemini ? 'bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300' : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
              }`}>
                {providers?.hasGemini ? 'Connected' : 'Not Configured'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="text-[11px] font-bold text-slate-500">Gemini API Key</label>
                <input
                  type="password"
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder="AIza..."
                  className="w-full mt-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-xs outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500">Gemini Model</label>
                <select
                  value={config.geminiModel || 'gemini-2.5-flash'}
                  onChange={(e) => setConfig(prev => ({ ...prev, geminiModel: e.target.value }))}
                  className="w-full mt-1 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-bold outline-none"
                >
                  <option value="gemini-2.5-flash">gemini-2.5-flash (Fast Long-Form)</option>
                  <option value="gemini-2.5-pro">gemini-2.5-pro (Deep Literary)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Defaults */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="font-bold text-slate-600 dark:text-slate-300">Default Author Name</label>
              <input
                type="text"
                value={config.defaultAuthorName || ''}
                onChange={(e) => setConfig(prev => ({ ...prev, defaultAuthorName: e.target.value }))}
                className="w-full mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 outline-none"
              />
            </div>
            <div>
              <label className="font-bold text-slate-600 dark:text-slate-300">Default Art Style</label>
              <select
                value={config.defaultArtStyle || ART_STYLES[0]}
                onChange={(e) => setConfig(prev => ({ ...prev, defaultArtStyle: e.target.value }))}
                className="w-full mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold outline-none"
              >
                {ART_STYLES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="font-bold text-slate-600 dark:text-slate-300">Default Pages (20–30)</label>
              <input
                type="number"
                min={20}
                max={30}
                value={config.defaultPageCount || 24}
                onChange={(e) => setConfig(prev => ({ ...prev, defaultPageCount: Math.max(20, Math.min(30, Number(e.target.value) || 24)) }))}
                className="w-full mt-1 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 font-bold outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={configSaving}
            onClick={() => handleSaveConfig()}
            className="px-6 py-3 rounded-2xl bg-gradient-to-r from-brand-500 to-purple-600 hover:brightness-110 text-white font-black text-xs sm:text-sm flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{configSaving ? 'Saving AI Configuration...' : 'Save AI Engine Configuration'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
