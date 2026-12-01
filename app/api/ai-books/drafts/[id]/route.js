import { NextResponse } from 'next/server';
import {
  getAiBookDraftByIdFromDb,
  saveAiBookDraftToDb,
  deleteAiBookDraftFromDb
} from '@/lib/db';
import { computeDraftWordCount } from '@/lib/aiBookEngine';

export const dynamic = 'force-dynamic';

async function resolveParams(context) {
  if (!context) return {};
  if (context.params && typeof context.params.then === 'function') {
    return await context.params;
  }
  return context.params || {};
}

export async function GET(request, context) {
  try {
    const { id } = await resolveParams(context);
    const draft = await getAiBookDraftByIdFromDb(id);
    if (!draft) {
      return NextResponse.json({ success: false, error: 'Draft not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true, draft });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message || 'Failed to load draft' }, { status: 500 });
  }
}

export async function PUT(request, context) {
  try {
    const { id } = await resolveParams(context);
    const existing = await getAiBookDraftByIdFromDb(id);
    const body = await request.json();
    const incoming = body.draft || body;

    const merged = {
      ...(existing || {}),
      ...incoming,
      id: existing?.id || id
    };

    // Recompute page & word telemetry after admin edits
    merged.wordCount = computeDraftWordCount(merged);
    if (merged.bookFormat === 'picture_book') {
      merged.pagesWritten = merged.chapters?.[0]?.pages?.length || 0;
    } else {
      merged.pagesWritten = merged.chapters?.length || 0;
    }

    const saved = await saveAiBookDraftToDb(merged);
    return NextResponse.json({
      success: true,
      message: 'Draft edits saved.',
      draft: saved.draft
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message || 'Failed to update draft' }, { status: 500 });
  }
}

export async function DELETE(request, context) {
  try {
    const { id } = await resolveParams(context);
    await deleteAiBookDraftFromDb(id);
    return NextResponse.json({ success: true, message: 'AI book draft deleted.' });
  } catch (error) {
    return NextResponse.json({ success: false, error: error.message || 'Failed to delete draft' }, { status: 500 });
  }
}
