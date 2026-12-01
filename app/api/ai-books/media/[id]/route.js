import { NextResponse } from 'next/server';
import { getAiMediaFromDb } from '@/lib/db';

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
    if (!id) {
      return new NextResponse('Missing media id', { status: 400 });
    }

    const media = await getAiMediaFromDb(id);
    if (!media || !media.buffer) {
      return new NextResponse('Artwork not found', { status: 404 });
    }

    return new NextResponse(media.buffer, {
      status: 200,
      headers: {
        'Content-Type': media.mimeType || 'image/svg+xml',
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    });
  } catch (error) {
    console.error('[API /api/ai-books/media GET]', error);
    return new NextResponse('Error serving media', { status: 500 });
  }
}
