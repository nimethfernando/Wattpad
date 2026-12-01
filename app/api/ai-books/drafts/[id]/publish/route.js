import { NextResponse } from 'next/server';
import {
  getAiBookDraftByIdFromDb,
  saveAiBookDraftToDb,
  saveStoryToDb
} from '@/lib/db';
import { convertDraftToAvoraStory } from '@/lib/aiBookEngine';

export const dynamic = 'force-dynamic';

async function resolveParams(context) {
  if (!context) return {};
  if (context.params && typeof context.params.then === 'function') {
    return await context.params;
  }
  return context.params || {};
}

export async function POST(request, context) {
  try {
    const { id } = await resolveParams(context);
    const body = await request.json().catch(() => ({}));

    // Prefer the latest admin-edited draft passed in body, or load from DB
    let draft = body.draft || (await getAiBookDraftByIdFromDb(id));
    if (!draft) {
      return NextResponse.json({ success: false, error: 'AI book draft not found' }, { status: 404 });
    }

    if (!draft.chapters || draft.chapters.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Cannot publish an empty book. Generate or add pages first.' },
        { status: 400 }
      );
    }

    // Convert draft to live Avora story and persist to avora_stories
    const liveStory = convertDraftToAvoraStory(draft);
    const savedStory = await saveStoryToDb(liveStory);

    // Update draft status to published with reference to live story
    const updatedDraft = {
      ...draft,
      id: draft.id || id,
      status: 'published',
      publishedSlug: savedStory.story.slug,
      publishedStoryId: savedStory.story.id,
      publishedAt: new Date().toISOString()
    };
    const savedDraft = await saveAiBookDraftToDb(updatedDraft);

    return NextResponse.json({
      success: true,
      message: `"${savedStory.story.title}" is now live in Avora Library!`,
      story: savedStory.story,
      draft: savedDraft.draft
    });
  } catch (error) {
    console.error('[API /api/ai-books/drafts/[id]/publish POST]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to publish AI book' },
      { status: 500 }
    );
  }
}
