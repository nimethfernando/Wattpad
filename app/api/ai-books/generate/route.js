import { NextResponse } from 'next/server';
import {
  getAiBookConfigFromDb,
  getAiBookDraftByIdFromDb,
  saveAiBookDraftToDb,
  saveAiBookConfigToDb
} from '@/lib/db';
import {
  generateBookOutlineAndCover,
  writeBookBatch,
  generateBookArtwork,
  rewriteBookSection
} from '@/lib/aiBookEngine';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

export async function POST(request) {
  try {
    const config = await getAiBookConfigFromDb();

    if (!config.aiEnabled) {
      return NextResponse.json(
        {
          success: false,
          error: 'AI Book Studio is currently paused by the Master Kill Switch. Re-enable AI Book Studio in AI Configuration or Platform Settings.'
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { action } = body;

    // 1. OUTLINE + COVER ART
    if (action === 'outline') {
      const {
        prompt,
        customTitle = '',
        genre = 'Fantasy',
        bookFormat = 'novel',
        targetPages = 24,
        ageRating = '13+',
        authorName = '',
        tone = 'Atmospheric & Page-Turning',
        artStyle = config.defaultArtStyle || 'Cinematic Editorial Book Art',
        illustrationDensity = 'key_scenes'
      } = body;

      if (!prompt || !prompt.trim()) {
        return NextResponse.json(
          { success: false, error: 'Please enter a book prompt or story premise.' },
          { status: 400 }
        );
      }

      const draft = await generateBookOutlineAndCover({
        config,
        prompt: prompt.trim(),
        customTitle,
        genre,
        bookFormat,
        targetPages,
        ageRating,
        authorName,
        tone,
        artStyle,
        illustrationDensity
      });

      const saved = await saveAiBookDraftToDb(draft);
      return NextResponse.json({
        success: true,
        draft: saved.draft
      });
    }

    // 2. WRITE BATCH OF PAGES/CHAPTERS + ILLUSTRATIONS
    if (action === 'write-batch') {
      const { draftId, startPage = 1, batchSize = 4 } = body;
      const draft = await getAiBookDraftByIdFromDb(draftId);
      if (!draft) {
        return NextResponse.json({ success: false, error: 'Draft not found' }, { status: 404 });
      }

      const result = await writeBookBatch({
        config,
        draft,
        startPage: Number(startPage) || 1,
        batchSize: Math.max(1, Math.min(8, Number(batchSize) || 4))
      });

      const saved = await saveAiBookDraftToDb(result.draft);
      return NextResponse.json({
        success: true,
        draft: saved.draft,
        writtenCount: result.writtenCount,
        nextStartPage: result.nextStartPage,
        done: result.done
      });
    }

    // 3. GENERATE OR REGENERATE COVER / PAGE ILLUSTRATION
    if (action === 'generate-image') {
      const { draftId, kind = 'cover', pageNumber = 0, imagePrompt = '', sceneCaption = '' } = body;
      const draft = await getAiBookDraftByIdFromDb(draftId);
      if (!draft) {
        return NextResponse.json({ success: false, error: 'Draft not found' }, { status: 404 });
      }

      const art = await generateBookArtwork({
        config,
        bookSlug: draft.slug,
        kind,
        title: draft.title,
        author: draft.author,
        genre: draft.genre,
        subtitle: draft.subtitle,
        sceneCaption: sceneCaption || draft.title,
        artStyle: draft.artStyle || config.defaultArtStyle,
        imagePrompt,
        pageNumber: Number(pageNumber) || 0
      });

      if (kind === 'cover') {
        draft.cover = art.url;
        if (imagePrompt) draft.coverPrompt = imagePrompt;
        draft.coverProvider = art.providerUsed;
      } else if (draft.bookFormat === 'picture_book') {
        const pages = draft.chapters?.[0]?.pages || [];
        const target = pages.find(p => Number(p.pageNumber) === Number(pageNumber));
        if (target) {
          target.image = art.url;
          if (imagePrompt) target.imagePrompt = imagePrompt;
        }
      } else {
        const target = (draft.chapters || []).find(c => Number(c.number) === Number(pageNumber));
        if (target) {
          target.illustration = art.url;
          target.illustrationCaption = sceneCaption || target.illustrationCaption || `Chapter ${target.number}: ${target.title}`;
          if (imagePrompt) target.imagePrompt = imagePrompt;
        }
      }

      draft.updatedAt = new Date().toISOString();
      const saved = await saveAiBookDraftToDb(draft);

      return NextResponse.json({
        success: true,
        artwork: art,
        draft: saved.draft
      });
    }

    // 4. ADMIN AI REWRITE OF A SINGLE CHAPTER / PAGE
    if (action === 'rewrite-section') {
      const { draftId, pageNumber, instruction } = body;
      if (!instruction || !instruction.trim()) {
        return NextResponse.json({ success: false, error: 'Please provide an editorial revision instruction.' }, { status: 400 });
      }
      const draft = await getAiBookDraftByIdFromDb(draftId);
      if (!draft) {
        return NextResponse.json({ success: false, error: 'Draft not found' }, { status: 404 });
      }

      const result = await rewriteBookSection({
        config,
        draft,
        pageNumber: Number(pageNumber) || 1,
        instruction: instruction.trim()
      });

      const saved = await saveAiBookDraftToDb(result.draft);
      return NextResponse.json({
        success: true,
        providerUsed: result.providerUsed,
        draft: saved.draft
      });
    }

    // 5. RECORD AUTO-QUEUE RUN TIMESTAMP
    if (action === 'mark-auto-run') {
      await saveAiBookConfigToDb({ ...config, lastAutoRunAt: new Date().toISOString() });
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ success: false, error: `Unknown action: ${action}` }, { status: 400 });
  } catch (error) {
    console.error('[API /api/ai-books/generate POST]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'AI book generation failed' },
      { status: 500 }
    );
  }
}
