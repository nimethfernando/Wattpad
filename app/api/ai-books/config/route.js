import { NextResponse } from 'next/server';
import { getAiBookConfigFromDb, saveAiBookConfigToDb } from '@/lib/db';
import { maskApiKey, resolveActiveProviders } from '@/lib/aiBookEngine';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const config = await getAiBookConfigFromDb();
    const providers = resolveActiveProviders(config);

    // Mask secret API keys before returning to Admin UI
    const safeConfig = {
      ...config,
      openaiApiKey: maskApiKey(config.openaiApiKey),
      geminiApiKey: maskApiKey(config.geminiApiKey),
      hasOpenAiKeyStored: Boolean(config.openaiApiKey && config.openaiApiKey.trim().length > 0),
      hasGeminiKeyStored: Boolean(config.geminiApiKey && config.geminiApiKey.trim().length > 0),
      hasOpenAiEnvKey: Boolean(process.env.OPENAI_API_KEY),
      hasGeminiEnvKey: Boolean(process.env.GEMINI_API_KEY)
    };

    const res = NextResponse.json({
      success: true,
      config: safeConfig,
      providers
    });
    res.headers.set('Cache-Control', 'no-store');
    return res;
  } catch (error) {
    console.error('[API /api/ai-books/config GET]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load AI Book configuration' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const incoming = body.config || body;
    const existing = await getAiBookConfigFromDb();

    // Preserve stored API keys if client sent back the masked placeholder
    const nextConfig = {
      ...existing,
      ...incoming
    };

    if (incoming.openaiApiKey === undefined || (typeof incoming.openaiApiKey === 'string' && incoming.openaiApiKey.includes('••••'))) {
      nextConfig.openaiApiKey = existing.openaiApiKey || '';
    } else if (incoming.clearOpenAiKey) {
      nextConfig.openaiApiKey = '';
    }

    if (incoming.geminiApiKey === undefined || (typeof incoming.geminiApiKey === 'string' && incoming.geminiApiKey.includes('••••'))) {
      nextConfig.geminiApiKey = existing.geminiApiKey || '';
    } else if (incoming.clearGeminiKey) {
      nextConfig.geminiApiKey = '';
    }

    delete nextConfig.clearOpenAiKey;
    delete nextConfig.clearGeminiKey;
    delete nextConfig.hasOpenAiKeyStored;
    delete nextConfig.hasGeminiKeyStored;
    delete nextConfig.hasOpenAiEnvKey;
    delete nextConfig.hasGeminiEnvKey;

    const saved = await saveAiBookConfigToDb(nextConfig);
    const providers = resolveActiveProviders(saved.config);

    return NextResponse.json({
      success: true,
      message: 'AI Book Studio configuration saved successfully.',
      config: {
        ...saved.config,
        openaiApiKey: maskApiKey(saved.config.openaiApiKey),
        geminiApiKey: maskApiKey(saved.config.geminiApiKey),
        hasOpenAiKeyStored: Boolean(saved.config.openaiApiKey && saved.config.openaiApiKey.trim().length > 0),
        hasGeminiKeyStored: Boolean(saved.config.geminiApiKey && saved.config.geminiApiKey.trim().length > 0),
        hasOpenAiEnvKey: Boolean(process.env.OPENAI_API_KEY),
        hasGeminiEnvKey: Boolean(process.env.GEMINI_API_KEY)
      },
      providers
    });
  } catch (error) {
    console.error('[API /api/ai-books/config POST]', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to save AI Book configuration' },
      { status: 500 }
    );
  }
}
