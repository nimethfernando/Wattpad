import { NextResponse } from 'next/server';
import { getAiBookDraftsFromDb, saveAiBookDraftToDb } from '@/lib/db';
import { computeDraftWordCount } from '@/lib/aiBookEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const drafts = await getAiBookDraftsFromDb();
    const res = NextResponse.json({
      success: true,
      count: drafts.length,
      drafts
    });
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } catch (error) {
    console.error('[API /api/ai-books/drafts GET]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load AI book drafts' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const draft = body.draft || body;
    if (!draft || !draft.title) {
      return NextResponse.json(
        { success: false, error: 'Draft title is required' },
        { status: 400 }
      );
    }

    draft.wordCount = computeDraftWordCount(draft);
    const saved = await saveAiBookDraftToDb(draft);
    return NextResponse.json({
      success: true,
      draft: saved.draft
    });
  } catch (error) {
    console.error('[API /api/ai-books/drafts POST]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to save AI book draft' },
      { status: 500 }
    );
  }
}
