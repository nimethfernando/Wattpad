import { saveAiMediaToDb } from './db';

/**
 * Avora AI Book Studio Engine
 * Supports:
 * - OpenAI (GPT-4o / GPT-4o-mini + DALL-E 3)
 * - Google Gemini (Gemini 2.5 Flash / Pro + Imagen)
 * - Built-in Rich Studio Fallback (Zero API Key Needed)
 */

export function maskApiKey(key) {
  if (!key || typeof key !== 'string' || key.trim().length === 0) return '';
  const k = key.trim();
  if (k.length <= 8) return '••••••••';
  return `${k.slice(0, 5)}••••••${k.slice(-4)}`;
}

export function slugify(text) {
  return String(text || 'untitled-book')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)+/g, '')
    .slice(0, 80) || `book-${Date.now()}`;
}

export function countWords(text) {
  if (!text) return 0;
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

export function computeDraftWordCount(draft) {
  if (!draft) return 0;
  let total = 0;
  if (Array.isArray(draft.chapters)) {
    for (const ch of draft.chapters) {
      if (Array.isArray(ch.paragraphs)) {
        for (const p of ch.paragraphs) {
          if (p?.text && !p.text.trim().startsWith('![')) {
            total += countWords(p.text);
          }
        }
      }
      if (Array.isArray(ch.pages)) {
        for (const pg of ch.pages) {
          total += countWords(pg?.text || '') + countWords(pg?.caption || '');
        }
      }
    }
  }
  return total;
}

function getEffectiveKeys(config = {}) {
  const openaiKey = (config.openaiApiKey && !config.openaiApiKey.includes('••••'))
    ? config.openaiApiKey.trim()
    : (process.env.OPENAI_API_KEY || '').trim();
  const geminiKey = (config.geminiApiKey && !config.geminiApiKey.includes('••••'))
    ? config.geminiApiKey.trim()
    : (process.env.GEMINI_API_KEY || '').trim();
  return { openaiKey, geminiKey };
}

export function resolveActiveProviders(config = {}) {
  const { openaiKey, geminiKey } = getEffectiveKeys(config);
  let llm = 'fallback';
  const prefLlm = config.llmProvider || 'auto';

  if (prefLlm === 'openai' && openaiKey) llm = 'openai';
  else if (prefLlm === 'gemini' && geminiKey) llm = 'gemini';
  else if (prefLlm === 'auto') {
    if (openaiKey) llm = 'openai';
    else if (geminiKey) llm = 'gemini';
    else llm = 'fallback';
  }

  let image = 'svg_studio';
  const prefImg = config.imageProvider || 'auto';
  if (prefImg === 'dalle3' && openaiKey) image = 'dalle3';
  else if (prefImg === 'gemini_imagen' && geminiKey) image = 'gemini_imagen';
  else if (prefImg === 'auto') {
    if (openaiKey) image = 'dalle3';
    else if (geminiKey) image = 'gemini_imagen';
    else image = 'svg_studio';
  }

  return {
    llm,
    image,
    hasOpenAI: Boolean(openaiKey),
    hasGemini: Boolean(geminiKey),
    openaiModel: config.openaiModel || 'gpt-4o',
    geminiModel: config.geminiModel || 'gemini-2.5-flash'
  };
}

// ==========================================
// LLM Calling Layer (OpenAI & Gemini REST)
// ==========================================
function extractJsonFromText(raw) {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  // Try direct parse
  try { return JSON.parse(trimmed); } catch {}
  // Try fenced ```json ... ```
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    try { return JSON.parse(fenceMatch[1].trim()); } catch {}
  }
  // Try outermost braces
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    try { return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1)); } catch {}
  }
  return null;
}

async function callOpenAiJson({ apiKey, model = 'gpt-4o', systemPrompt, userPrompt, maxTokens = 4096 }) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.85,
      max_tokens: maxTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt }
      ]
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`OpenAI API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content || '';
  const parsed = extractJsonFromText(content);
  if (!parsed) throw new Error('OpenAI returned non-JSON response');
  return parsed;
}

async function callGeminiJson({ apiKey, model = 'gemini-2.5-flash', systemPrompt, userPrompt, maxTokens = 6000 }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature: 0.85,
        maxOutputTokens: maxTokens,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  const content = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const parsed = extractJsonFromText(content);
  if (!parsed) throw new Error('Gemini returned non-JSON response');
  return parsed;
}

async function callConfiguredLlmJson(config, { systemPrompt, userPrompt, maxTokens = 4096 }) {
  const { openaiKey, geminiKey } = getEffectiveKeys(config);
  const active = resolveActiveProviders(config);

  if (active.llm === 'openai' && openaiKey) {
    try {
      const result = await callOpenAiJson({
        apiKey: openaiKey,
        model: active.openaiModel,
        systemPrompt,
        userPrompt,
        maxTokens
      });
      return { data: result, providerUsed: `OpenAI (${active.openaiModel})` };
    } catch (err) {
      console.warn('[AI Book Engine] OpenAI call failed, checking secondary provider:', err.message);
      if (geminiKey && config.llmProvider === 'auto') {
        try {
          const result = await callGeminiJson({
            apiKey: geminiKey,
            model: active.geminiModel,
            systemPrompt,
            userPrompt,
            maxTokens
          });
          return { data: result, providerUsed: `Google Gemini (${active.geminiModel})` };
        } catch (err2) {
          console.warn('[AI Book Engine] Gemini secondary call also failed:', err2.message);
        }
      }
    }
  } else if (active.llm === 'gemini' && geminiKey) {
    try {
      const result = await callGeminiJson({
        apiKey: geminiKey,
        model: active.geminiModel,
        systemPrompt,
        userPrompt,
        maxTokens
      });
      return { data: result, providerUsed: `Google Gemini (${active.geminiModel})` };
    } catch (err) {
      console.warn('[AI Book Engine] Gemini call failed, falling back:', err.message);
    }
  }

  return { data: null, providerUsed: 'Avora Studio Fallback Engine' };
}

// ==========================================
// Bespoke Artwork Generation (DALL-E 3 / Imagen / Rich SVG Studio)
// ==========================================
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapSvgLines(text, maxCharsPerLine = 22, maxLines = 3) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const w of words) {
    if ((current + ' ' + w).trim().length <= maxCharsPerLine) {
      current = (current + ' ' + w).trim();
    } else {
      if (current) lines.push(current);
      current = w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length > 0 ? lines : ['Untitled'];
}

const GENRE_PALETTES = {
  fantasy:       { bg1: '#0f1029', bg2: '#2b184a', bg3: '#5a2468', accent: '#f5b841', glow: '#a855f7', fog: '#c084fc', theme: 'celestial' },
  'sci-fi':      { bg1: '#030b17', bg2: '#0b2545', bg3: '#134e6f', accent: '#38bdf8', glow: '#22d3ee', fog: '#7dd3fc', theme: 'cosmos' },
  'science fiction': { bg1: '#030b17', bg2: '#0b2545', bg3: '#134e6f', accent: '#38bdf8', glow: '#22d3ee', fog: '#7dd3fc', theme: 'cosmos' },
  romance:       { bg1: '#230b1c', bg2: '#5c1839', bg3: '#9d2b57', accent: '#fda4af', glow: '#fb7185', fog: '#fecdd3', theme: 'botanical' },
  mystery:       { bg1: '#090d14', bg2: '#1a2433', bg3: '#2c3d55', accent: '#f59e0b', glow: '#fbbf24', fog: '#94a3b8', theme: 'noir' },
  thriller:      { bg1: '#12080a', bg2: '#331117', bg3: '#591c25', accent: '#ef4444', glow: '#f97316', fog: '#fca5a5', theme: 'noir' },
  horror:        { bg1: '#070709', bg2: '#1f1018', bg3: '#3b1522', accent: '#e11d48', glow: '#be123c', fog: '#9f1239', theme: 'gothic' },
  adventure:     { bg1: '#0c2329', bg2: '#154b52', bg3: '#267871', accent: '#fbbf24', glow: '#34d399', fog: '#a7f3d0', theme: 'peaks' },
  'kids books':  { bg1: '#1d4ed8', bg2: '#38bdf8', bg3: '#fde047', accent: '#fb923c', glow: '#facc15', fog: '#fef08a', theme: 'storybook' },
  'fairy tales & fables': { bg1: '#1e1b4b', bg2: '#4c1d95', bg3: '#be185d', accent: '#fde047', glow: '#f472b6', fog: '#f5d0fe', theme: 'storybook' },
  'educational stories':  { bg1: '#064e3b', bg2: '#0d9488', bg3: '#38bdf8', accent: '#fde047', glow: '#34d399', fog: '#ccfbf1', theme: 'storybook' },
  'historical fiction':   { bg1: '#1c130a', bg2: '#452c16', bg3: '#784a22', accent: '#f59e0b', glow: '#d97706', fog: '#fde68a', theme: 'arch' },
  werewolf:      { bg1: '#090b1a', bg2: '#1e1b3a', bg3: '#3b2454', accent: '#e2e8f0', glow: '#818cf8', fog: '#c7d2fe', theme: 'lunar' },
  default:       { bg1: '#101426', bg2: '#23294f', bg3: '#4c2a6a', accent: '#f97316', glow: '#fb923c', fog: '#fed7aa', theme: 'celestial' }
};

function getPaletteForGenre(genre = '', seedOffset = 0) {
  const key = String(genre || '').toLowerCase().trim();
  const base = GENRE_PALETTES[key] || GENRE_PALETTES.default;
  if (seedOffset === 0) return base;
  // Subtle artistic palette variation per scene/page
  const variants = [
    base,
    { ...base, bg1: '#0b132b', bg2: '#1c2541', bg3: '#3a506b', accent: base.accent },
    { ...base, bg1: '#1a1026', bg2: '#3d1e4f', bg3: '#6b2d5c', accent: '#fbbf24' },
    { ...base, bg1: '#091f24', bg2: '#134e4a', bg3: '#0f766e', accent: '#fcd34d' },
    { ...base, bg1: '#1f1218', bg2: '#4c1d3d', bg3: '#831843', accent: '#fda4af' }
  ];
  return variants[seedOffset % variants.length];
}

function generateStarsSvg(seed, width, height, count = 45) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const h = hashString(`${seed}-star-${i}`);
    const cx = (h % (width - 40)) + 20;
    const cy = ((h >> 4) % Math.floor(height * 0.58)) + 16;
    const r = ((h % 18) / 10) + 0.7;
    const op = (((h % 65) + 25) / 100).toFixed(2);
    out += `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="#ffffff" opacity="${op}"/>`;
  }
  return out;
}

export function buildBespokeCoverSvg({ title, author, genre, subtitle = '', artStyle = '', seed = '' }) {
  const p = getPaletteForGenre(genre, 0);
  const h = hashString(`${title}-${genre}-${seed}`);
  const titleLines = wrapSvgLines(title, 18, 3);
  const moonX = 320 + (h % 160);
  const moonY = 250 + (h % 60);
  const stars = generateStarsSvg(h, 800, 1066, 65);

  const titleSvg = titleLines.map((line, i) =>
    `<text x="400" y="${695 + i * 58}" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="48" font-weight="800" fill="#ffffff" letter-spacing="1.5">${escapeXml(line)}</text>`
  ).join('\n');

  const motifSvg = p.theme === 'cosmos'
    ? `
      <circle cx="${moonX}" cy="${moonY}" r="115" fill="url(#orbGrad)" opacity="0.92"/>
      <ellipse cx="${moonX}" cy="${moonY}" rx="225" ry="44" fill="none" stroke="${p.accent}" stroke-width="3" opacity="0.65" transform="rotate(-18 ${moonX} ${moonY})"/>
      <ellipse cx="${moonX}" cy="${moonY}" rx="185" ry="30" fill="none" stroke="#ffffff" stroke-width="1.2" opacity="0.4" transform="rotate(-18 ${moonX} ${moonY})"/>
      <path d="M0 640 L150 560 L300 615 L470 520 L650 595 L800 545 L800 1066 L0 1066 Z" fill="${p.bg1}" opacity="0.88"/>
    `
    : p.theme === 'storybook'
    ? `
      <circle cx="${moonX}" cy="${moonY}" r="96" fill="url(#orbGrad)" opacity="0.95"/>
      <g opacity="0.9">
        <ellipse cx="190" cy="360" rx="110" ry="38" fill="#ffffff" opacity="0.32"/>
        <ellipse cx="620" cy="300" rx="130" ry="42" fill="#ffffff" opacity="0.28"/>
        <ellipse cx="420" cy="430" rx="95" ry="30" fill="#ffffff" opacity="0.22"/>
      </g>
      <path d="M0 610 Q200 500 410 580 T800 540 L800 1066 L0 1066 Z" fill="${p.bg2}" opacity="0.82"/>
      <path d="M0 670 Q240 575 490 640 T800 605 L800 1066 L0 1066 Z" fill="${p.bg1}" opacity="0.94"/>
    `
    : `
      <circle cx="${moonX}" cy="${moonY}" r="105" fill="url(#orbGrad)" opacity="0.92"/>
      <circle cx="${moonX}" cy="${moonY}" r="150" fill="none" stroke="${p.accent}" stroke-width="1.2" stroke-dasharray="6 10" opacity="0.5"/>
      <circle cx="${moonX}" cy="${moonY}" r="195" fill="none" stroke="${p.fog}" stroke-width="0.8" opacity="0.3"/>
      <path d="M0 590 L130 495 L250 560 L400 430 L560 545 L690 480 L800 560 L800 1066 L0 1066 Z" fill="${p.bg2}" opacity="0.82"/>
      <path d="M0 660 L190 565 L355 625 L520 535 L700 610 L800 570 L800 1066 L0 1066 Z" fill="${p.bg1}" opacity="0.96"/>
    `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 1066" width="800" height="1066">
  <defs>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.bg1}"/>
      <stop offset="52%" stop-color="${p.bg2}"/>
      <stop offset="100%" stop-color="${p.bg3}"/>
    </linearGradient>
    <radialGradient id="orbGrad" cx="35%" cy="35%" r="65%">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="45%" stop-color="${p.accent}"/>
      <stop offset="100%" stop-color="${p.glow}" stop-opacity="0.1"/>
    </radialGradient>
    <radialGradient id="vignette" cx="50%" cy="45%" r="65%">
      <stop offset="50%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.55"/>
    </radialGradient>
    <linearGradient id="bottomFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.bg1}" stop-opacity="0"/>
      <stop offset="45%" stop-color="${p.bg1}" stop-opacity="0.85"/>
      <stop offset="100%" stop-color="#050711" stop-opacity="0.98"/>
    </linearGradient>
  </defs>
  <rect width="800" height="1066" fill="url(#skyGrad)"/>
  ${stars}
  <circle cx="${moonX}" cy="${moonY}" r="240" fill="${p.glow}" opacity="0.14"/>
  ${motifSvg}
  <rect y="560" width="800" height="506" fill="url(#bottomFade)"/>
  <rect width="800" height="1066" fill="url(#vignette)"/>
  <rect x="34" y="34" width="732" height="998" rx="18" fill="none" stroke="${p.accent}" stroke-width="2" opacity="0.45"/>
  <rect x="46" y="46" width="708" height="974" rx="12" fill="none" stroke="#ffffff" stroke-width="0.7" opacity="0.22"/>
  <rect x="255" y="76" width="290" height="34" rx="17" fill="#000000" fill-opacity="0.45" stroke="${p.accent}" stroke-opacity="0.5"/>
  <text x="400" y="98" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="13" font-weight="800" fill="${p.accent}" letter-spacing="3">${escapeXml((genre || 'ORIGINAL EDITION').toUpperCase())}</text>
  <line x1="250" y1="628" x2="550" y2="628" stroke="${p.accent}" stroke-width="1.5" opacity="0.65"/>
  <circle cx="400" cy="628" r="4.5" fill="${p.accent}"/>
  ${titleSvg}
  ${subtitle ? `<text x="400" y="885" text-anchor="middle" font-family="system-ui, sans-serif" font-size="18" fill="${p.fog}" opacity="0.9">${escapeXml(subtitle.slice(0, 52))}</text>` : ''}
  <text x="400" y="950" text-anchor="middle" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="700" fill="#f8fafc" letter-spacing="2.5">${escapeXml((author || 'AVORA STUDIO').toUpperCase())}</text>
  <text x="400" y="990" text-anchor="middle" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="${p.accent}" opacity="0.75" letter-spacing="4">AVORA LIBRARY EDITION</text>
</svg>`;
}

export function buildSceneIllustrationSvg({ title, sceneCaption, genre, pageNumber = 1, artStyle = '', seed = '' }) {
  const h = hashString(`${title}-${sceneCaption}-${pageNumber}-${seed}`);
  const p = getPaletteForGenre(genre, pageNumber);
  const stars = generateStarsSvg(h, 1200, 680, 55);
  const sunX = 240 + (h % 720);
  const sunY = 140 + (h % 140);
  const variant = pageNumber % 4;

  let landscapeSvg = '';
  if (variant === 0) {
    // Mountain sanctuary & glowing portal arch
    landscapeSvg = `
      <path d="M0 440 L180 310 L350 400 L560 250 L790 380 L1020 280 L1200 390 L1200 680 L0 680 Z" fill="${p.bg2}" opacity="0.85"/>
      <path d="M0 520 L240 410 L480 480 L760 365 L980 470 L1200 410 L1200 680 L0 680 Z" fill="${p.bg1}" opacity="0.94"/>
      <path d="M530 560 L530 390 A70 70 0 0 1 670 390 L670 560 Z" fill="${p.glow}" opacity="0.28" stroke="${p.accent}" stroke-width="2.5"/>
      <path d="M555 560 L555 410 A45 45 0 0 1 645 410 L645 560 Z" fill="${p.accent}" opacity="0.35"/>
    `;
  } else if (variant === 1) {
    // Ocean horizon with celestial reflection & silhouette vessel
    landscapeSvg = `
      <rect y="405" width="1200" height="275" fill="${p.bg1}" opacity="0.9"/>
      <ellipse cx="${sunX}" cy="440" rx="180" ry="18" fill="${p.accent}" opacity="0.35"/>
      <ellipse cx="${sunX}" cy="485" rx="130" ry="12" fill="${p.accent}" opacity="0.25"/>
      <ellipse cx="${sunX}" cy="530" rx="85" ry="8" fill="${p.accent}" opacity="0.18"/>
      <path d="M0 410 Q300 385 600 412 T1200 402 L1200 430 L0 430 Z" fill="${p.bg2}" opacity="0.6"/>
      <path d="M740 420 L840 420 L822 442 L755 442 Z" fill="#070a14"/>
      <path d="M790 420 L790 345 L830 405 Z" fill="${p.fog}" opacity="0.7"/>
    `;
  } else if (variant === 2) {
    // Enchanted forest silhouettes & floating lanterns
    let lanterns = '';
    for (let i = 0; i < 12; i++) {
      const lh = hashString(`${h}-lan-${i}`);
      const lx = 120 + (lh % 960);
      const ly = 210 + (lh % 240);
      const lr = 4 + (lh % 7);
      lanterns += `<circle cx="${lx}" cy="${ly}" r="${lr * 2.5}" fill="${p.accent}" opacity="0.22"/><circle cx="${lx}" cy="${ly}" r="${lr}" fill="#fff7ed" opacity="0.88"/>`;
    }
    landscapeSvg = `
      <path d="M0 470 Q320 390 640 450 T1200 420 L1200 680 L0 680 Z" fill="${p.bg2}" opacity="0.85"/>
      <path d="M70 680 L110 340 L150 680 Z M180 680 L230 300 L280 680 Z M920 680 L970 310 L1020 680 Z M1050 680 L1100 350 L1150 680 Z" fill="${p.bg1}" opacity="0.92"/>
      ${lanterns}
    `;
  } else {
    // Grand library / futuristic citadel spires
    landscapeSvg = `
      <path d="M0 480 L140 480 L140 330 L170 290 L200 330 L200 480 L380 480 L380 260 L430 200 L480 260 L480 480 L720 480 L720 290 L765 230 L810 290 L810 480 L1020 480 L1020 350 L1060 310 L1100 350 L1100 480 L1200 480 L1200 680 L0 680 Z" fill="${p.bg1}" opacity="0.92"/>
      <rect x="422" y="290" width="16" height="32" rx="8" fill="${p.accent}" opacity="0.8"/>
      <rect x="422" y="345" width="16" height="32" rx="8" fill="${p.accent}" opacity="0.65"/>
      <rect x="757" y="315" width="16" height="30" rx="8" fill="${p.accent}" opacity="0.8"/>
      <rect x="163" y="365" width="14" height="26" rx="7" fill="${p.accent}" opacity="0.7"/>
    `;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 680" width="1200" height="680">
  <defs>
    <linearGradient id="sceneSky" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.bg1}"/>
      <stop offset="55%" stop-color="${p.bg2}"/>
      <stop offset="100%" stop-color="${p.bg3}"/>
    </linearGradient>
    <radialGradient id="sceneSun" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/>
      <stop offset="45%" stop-color="${p.accent}" stop-opacity="0.8"/>
      <stop offset="100%" stop-color="${p.glow}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="captionFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#050711" stop-opacity="0"/>
      <stop offset="100%" stop-color="#050711" stop-opacity="0.88"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="680" fill="url(#sceneSky)"/>
  ${stars}
  <circle cx="${sunX}" cy="${sunY}" r="185" fill="url(#sceneSun)"/>
  <circle cx="${sunX}" cy="${sunY}" r="62" fill="#ffffff" opacity="0.88"/>
  ${landscapeSvg}
  <rect y="500" width="1200" height="180" fill="url(#captionFade)"/>
  <rect x="24" y="24" width="1152" height="632" rx="18" fill="none" stroke="${p.accent}" stroke-width="1.5" opacity="0.38"/>
  <rect x="44" y="42" width="150" height="32" rx="16" fill="#000000" fill-opacity="0.5" stroke="${p.accent}" stroke-opacity="0.5"/>
  <text x="119" y="63" text-anchor="middle" font-family="system-ui, sans-serif" font-size="13" font-weight="800" fill="${p.accent}" letter-spacing="2">PLATE ${String(pageNumber).padStart(2, '0')}</text>
  <text x="600" y="618" text-anchor="middle" font-family="Georgia, 'Times New Roman', serif" font-size="24" font-style="italic" fill="#f8fafc" opacity="0.94">${escapeXml((sceneCaption || title || '').slice(0, 82))}</text>
</svg>`;
}

export async function generateBookArtwork({
  config = {},
  bookSlug = 'ai-book',
  kind = 'cover', // 'cover' | 'illustration'
  title = '',
  author = '',
  genre = 'Fantasy',
  subtitle = '',
  sceneCaption = '',
  artStyle = 'Cinematic Editorial Book Art',
  imagePrompt = '',
  pageNumber = 1
}) {
  const { openaiKey, geminiKey } = getEffectiveKeys(config);
  const active = resolveActiveProviders(config);
  const uniqueSuffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const mediaId = `${slugify(bookSlug).slice(0, 42)}_${kind}_p${pageNumber}_${uniqueSuffix}`;

  const fullPrompt = imagePrompt && imagePrompt.trim().length > 10
    ? `${imagePrompt.trim()}. Art style: ${artStyle}. High-detail editorial book artwork, atmospheric lighting, no watermarks, no garbled text.`
    : kind === 'cover'
      ? `Editorial book cover artwork for a ${genre} book titled "${title}". Art style: ${artStyle}. Rich dramatic composition, cinematic lighting, museum-quality illustration, no text or watermarks.`
      : `Book illustration for page ${pageNumber} of "${title}" (${genre}). Scene: ${sceneCaption}. Art style: ${artStyle}. Rich cinematic storytelling illustration, no text or watermarks.`;

  // 1. Try OpenAI DALL-E 3 if active
  if (active.image === 'dalle3' && openaiKey) {
    try {
      const size = kind === 'cover' ? '1024x1792' : '1792x1024';
      const res = await fetch('https://api.openai.com/v1/images/generations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${openaiKey}`
        },
        body: JSON.stringify({
          model: 'dall-e-3',
          prompt: fullPrompt.slice(0, 3900),
          n: 1,
          size,
          quality: 'standard',
          response_format: 'b64_json'
        })
      });

      if (res.ok) {
        const data = await res.json();
        const b64 = data?.data?.[0]?.b64_json;
        if (b64) {
          const saved = await saveAiMediaToDb({
            id: `${mediaId}.png`,
            bookSlug,
            kind,
            mimeType: 'image/png',
            dataBase64: b64,
            promptUsed: fullPrompt
          });
          return {
            url: saved.url,
            mediaId: saved.id,
            mimeType: 'image/png',
            providerUsed: 'OpenAI DALL-E 3',
            promptUsed: fullPrompt
          };
        }
      } else {
        const errText = await res.text().catch(() => '');
        console.warn('[AI Artwork] DALL-E 3 failed, falling back to SVG studio:', errText.slice(0, 180));
      }
    } catch (err) {
      console.warn('[AI Artwork] DALL-E 3 error, falling back to SVG studio:', err.message);
    }
  }

  // 2. Try Google Gemini Imagen if active
  if (active.image === 'gemini_imagen' && geminiKey) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict?key=${encodeURIComponent(geminiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt: fullPrompt.slice(0, 2000) }],
          parameters: {
            sampleCount: 1,
            aspectRatio: kind === 'cover' ? '3:4' : '16:9'
          }
        })
      });

      if (res.ok) {
        const data = await res.json();
        const b64 = data?.predictions?.[0]?.bytesBase64Encoded;
        if (b64) {
          const saved = await saveAiMediaToDb({
            id: `${mediaId}.png`,
            bookSlug,
            kind,
            mimeType: 'image/png',
            dataBase64: b64,
            promptUsed: fullPrompt
          });
          return {
            url: saved.url,
            mediaId: saved.id,
            mimeType: 'image/png',
            providerUsed: 'Google Imagen 3',
            promptUsed: fullPrompt
          };
        }
      } else {
        console.warn('[AI Artwork] Gemini Imagen unavailable, falling back to SVG studio.');
      }
    } catch (err) {
      console.warn('[AI Artwork] Gemini Imagen error, falling back to SVG studio:', err.message);
    }
  }

  // 3. Built-in Bespoke SVG Artwork Studio (Zero API Key Needed — Always Succeeds)
  const svgMarkup = kind === 'cover'
    ? buildBespokeCoverSvg({ title, author, genre, subtitle, artStyle, seed: uniqueSuffix })
    : buildSceneIllustrationSvg({ title, sceneCaption: sceneCaption || imagePrompt || title, genre, pageNumber, artStyle, seed: uniqueSuffix });

  const b64 = Buffer.from(svgMarkup, 'utf-8').toString('base64');
  const saved = await saveAiMediaToDb({
    id: `${mediaId}.svg`,
    bookSlug,
    kind,
    mimeType: 'image/svg+xml',
    dataBase64: b64,
    promptUsed: fullPrompt
  });

  return {
    url: saved.url,
    mediaId: saved.id,
    mimeType: 'image/svg+xml',
    providerUsed: 'Avora Bespoke Artwork Studio (SVG)',
    promptUsed: fullPrompt
  };
}

// ==========================================
// Rich Algorithmic Fallback Book Engine (Zero API Key Mode)
// Builds complete 20-30 page coherent books strictly anchored to the Admin's Prompt!
// ==========================================
function extractPromptKeywords(prompt = '') {
  const stop = new Set(['about', 'their', 'there', 'where', 'which', 'would', 'could', 'should', 'story', 'write', 'create', 'around', 'through', 'under', 'after', 'before', 'between', 'while', 'where', 'being', 'having', 'these', 'those', 'young', 'world', 'pages', 'chapters']);
  const words = String(prompt || '')
    .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 3 && !stop.has(w.toLowerCase()));
  return Array.from(new Set(words)).slice(0, 12);
}

function deriveBookTitleFromPrompt(prompt, genre) {
  const clean = String(prompt || '').trim();
  if (!clean) return `Chronicles of the ${genre || 'Hidden'} Realm`;
  const keywords = extractPromptKeywords(clean);
  const cap = (s) => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : '';
  if (keywords.length >= 3) {
    return `The ${cap(keywords[0])} of ${cap(keywords[1])} and ${cap(keywords[2])}`;
  }
  if (keywords.length >= 2) {
    return `${cap(keywords[0])} Beyond the ${cap(keywords[1])}`;
  }
  return `${cap(keywords[0] || genre || 'Starlight')}: An Original Chronicle`;
}

function buildFallbackBlueprint({
  prompt,
  customTitle,
  genre = 'Fantasy',
  bookFormat = 'novel',
  targetPages = 24,
  ageRating = '13+',
  authorName = 'Avora Studio AI',
  tone = 'Atmospheric & Page-Turning',
  artStyle = 'Cinematic Editorial Book Art'
}) {
  const pages = Math.max(20, Math.min(30, Number(targetPages) || 24));
  const title = (customTitle && customTitle.trim()) || deriveBookTitleFromPrompt(prompt, genre);
  const keywords = extractPromptKeywords(prompt);
  const motifA = keywords[0] || genre || 'destiny';
  const motifB = keywords[1] || 'horizon';
  const motifC = keywords[2] || 'secret';
  const isKids = ageRating === '3+' || ageRating === '7+' || bookFormat === 'picture_book';

  const characters = isKids
    ? [
        { name: 'Milo', role: 'Curious young explorer with an unstoppable imagination' },
        { name: 'Pippa', role: 'Clever best friend who carries a glowing lantern notebook' },
        { name: 'Barnaby', role: 'Gentle old owl who knows the songs of the wind' }
      ]
    : [
        { name: 'Lyra Vance', role: 'Resourceful protagonist drawn into the heart of the mystery' },
        { name: 'Kaelen Thorne', role: 'Guarded ally harboring knowledge of the old covenant' },
        { name: 'Archivist Sera', role: 'Keeper of forbidden maps and unspoken histories' },
        { name: 'Lord Vesper', role: 'Calculating rival racing to claim the same discovery' }
      ];

  const actBeats = isKids
    ? [
        'A Curious Morning Discovery', 'Packing the Adventure Satchel', 'Stepping Beyond the Garden Gate',
        'Whispering Trees and Secret Paths', 'Meeting a Friendly Guide', 'The Bridge of Painted Clouds',
        'A Puzzle Written in Starlight', 'The First Little Stumble', 'Sharing Snacks and Courage',
        'The Valley of Echoing Bells', 'Following the Golden Trail', 'A Sudden Gust of Wind',
        'Helping a Creature in Need', 'The Map Reveals a New Clue', 'Crossing the Shimmering River',
        'Lanterns in the Twilight', 'The Biggest Challenge Yet', 'Working Together as a Team',
        'A Clever Idea Shines Bright', 'The Secret Door Opens', 'A Sky Full of Wonder',
        'The Promise of True Friends', 'The Joyful Journey Home', 'Warm Cocoa and New Dreams',
        'Stars Over the Rooftop', 'The Treasure of Kindness', 'A New Page Awaits Tomorrow',
        'Whispers of the Next Adventure', 'A Song Under the Moon', 'Happily Ever After'
      ]
    : [
        'The Anomaly in the Quiet Hour', 'Fragments of an Unfinished Map', 'The Invitation Nobody Signed',
        'Footsteps in the Outer Quarter', 'A Reluctant Alliance', 'The Threshold of the Old Archive',
        'Voices Behind the Iron Lattice', 'The First Betrayal', 'Cipher of the Sunken Vault',
        'Night Crossing Through the Mist', 'The Watcher on the Spire', 'Echoes of a Forgotten Pact',
        'When the Compass Stops Turning', 'A Bargain Written in Ash', 'The Market of Borrowed Memories',
        'Truth Beneath the Floodline', 'Pursuit Across the Glass Bridges', 'The Sanctuary Fractures',
        'Confessions by Candlelight', 'The Mechanism Awakens', 'A Price Too Steep to Pay',
        'Storm Over the Citadel', 'The Final Ascent', 'Confrontation at the Meridian',
        'The Choice That Changes Everything', 'Aftermath in Silver Dawn', 'Letters Never Sent',
        'Rebuilding What Was Lost', 'The Horizon Opens Wide', 'Epilogue: The Next Turning'
      ];

  const outline = Array.from({ length: pages }, (_, i) => {
    const pageNum = i + 1;
    const act = pageNum <= Math.ceil(pages * 0.25) ? 'Act I: The Call & World'
      : pageNum <= Math.ceil(pages * 0.65) ? 'Act II: Rising Mysteries & Trials'
      : pageNum <= Math.ceil(pages * 0.88) ? 'Act III: Reckoning & Climax'
      : 'Act IV: Resolution & New Dawn';
    const beatTitle = actBeats[i % actBeats.length];
    return {
      pageNumber: pageNum,
      act,
      title: beatTitle,
      summary: `Page ${pageNum} (${act}): ${characters[0].name} and ${characters[1].name} navigate "${beatTitle}" as the core premise — ${prompt.slice(0, 140)} — deepens around ${motifA} and ${motifB}.`,
      imagePrompt: `${artStyle} illustration of "${beatTitle}" for ${genre} book "${title}", featuring ${characters[0].name} in a dramatic moment involving ${motifA} and ${motifB}, evocative lighting`
    };
  });

  const tags = Array.from(new Set([
    slugify(genre),
    ...keywords.slice(0, 4).map(k => slugify(k)),
    bookFormat === 'picture_book' ? 'illustrated-book' : 'ai-original'
  ])).filter(Boolean).slice(0, 6);

  return {
    title,
    subtitle: isKids ? `An Illustrated ${pages}-Page Storybook Adventure` : `A ${pages}-Page Original ${genre} Novel`,
    slug: `${slugify(title)}-${Date.now().toString(36).slice(-4)}`,
    author: authorName || 'Avora Studio AI',
    genre,
    ageRating,
    description: `${prompt.trim().slice(0, 320)}${prompt.trim().length > 320 ? '...' : ''} Crafted as a rich ${pages}-page ${bookFormat === 'picture_book' ? 'illustrated storybook' : `${genre.toLowerCase()} novel`} blending ${tone.toLowerCase()} storytelling with bespoke artwork.`,
    tags,
    characters,
    setting: `A vividly rendered ${genre.toLowerCase()} realm shaped by ${motifA}, ${motifB}, and ${motifC}`,
    coverPrompt: `${artStyle} book cover for "${title}" (${genre}): ${prompt.slice(0, 260)}`,
    outline
  };
}

function buildFallbackPageContent({ draft, outlineItem, pageIndex }) {
  const pageNum = outlineItem.pageNumber || (pageIndex + 1);
  const chars = draft.characters || [{ name: 'Lyra' }, { name: 'Kaelen' }, { name: 'Sera' }];
  const hero = chars[0]?.name || 'Lyra';
  const ally = chars[1]?.name || 'Kaelen';
  const mentor = chars[2]?.name || 'Sera';
  const keywords = extractPromptKeywords(draft.prompt || draft.description || '');
  const k1 = keywords[pageIndex % Math.max(1, keywords.length)] || 'mystery';
  const k2 = keywords[(pageIndex + 2) % Math.max(1, keywords.length)] || 'horizon';
  const isKids = draft.bookFormat === 'picture_book' || draft.ageRating === '3+' || draft.ageRating === '7+';

  if (draft.bookFormat === 'picture_book') {
    const morals = [
      'Curiosity opens doors that fear keeps closed.',
      'Kindness turns strangers into lifelong friends.',
      'Even the smallest voice can light up the darkest sky.',
      'Working together makes every mountain easier to climb.',
      'Listening carefully helps us discover hidden wonders.'
    ];
    return {
      pageNumber: pageNum,
      title: outlineItem.title,
      caption: `Page ${pageNum}: ${outlineItem.title}`,
      text: `On page ${pageNum} of their unforgettable journey, ${hero} and ${ally} arrived at ${outlineItem.title.toLowerCase()}. Everything around them sparkled with the magic of ${k1}, reminding them why they had set out in the first place: ${draft.prompt.slice(0, 140)}. "${ally}, look over there!" ${hero} whispered with wide, shining eyes. Step by careful step, they discovered that bravery was not about never feeling nervous—it was about smiling at your friend and taking the next step toward ${k2} together.`,
      moral: pageNum % 4 === 0 || pageNum === draft.targetPages ? morals[pageIndex % morals.length] : '',
      imagePrompt: outlineItem.imagePrompt
    };
  }

  // Long-form illustrated novel chapter/page (~320-400 words per page -> 7,500-11,000+ words across 20-30 pages!)
  const paragraphs = [
    `## ${outlineItem.act} — ${outlineItem.title}`,
    `The air shifted long before ${hero} crossed the threshold of ${outlineItem.title.toLowerCase()}. Every detail of the journey had pointed toward this hour—from the earliest whispers of ${k1} to the unmistakable pull of ${k2} humming just beneath the surface of ordinary life. ${draft.prompt.trim().replace(/\.$/, '')}, and with every mile behind them, the stakes had only grown sharper and more personal.`,
    `${ally} paused beside the weathered archway, studying the faint markings etched along the stone. "You feel it too, don't you?" ${ally} murmured, keeping one hand near the satchel where ${mentor}'s notes rested. "Nothing about this place was built by accident. Whoever left these signs wanted someone patient enough to read between the lines—and bold enough to keep walking when the lamps burn low."`,
    `> "Every story leaves a shadow before it reveals its true shape," ${mentor} had once warned them. "Watch what changes when nobody thinks you are looking."`,
    `${hero} stepped forward into the cool amber light, letting memory and instinct guide each movement. Around them, subtle clues began aligning like interlocking gears: a half-remembered name, a cadence in the distant wind, a quiet certainty that turning back was no longer an option. Whatever awaited beyond this chapter of "${draft.title}" would test every promise they had made so far—and reveal why the trail of ${k1} had chosen them in the first place.`,
    `Before the hour closed, a fresh revelation cut across the silence, altering the map they thought they understood. Looking out toward the unfolding ${k2}, ${hero} exchanged a resolute glance with ${ally}. The path ahead grew steeper from here, yet for the first time since the beginning, the true architecture of the mystery stood clearly in view.`
  ];

  return {
    pageNumber: pageNum,
    title: outlineItem.title,
    act: outlineItem.act,
    imagePrompt: outlineItem.imagePrompt,
    paragraphs: paragraphs.map((text, idx) => ({
      id: pageNum * 100 + idx + 1,
      text,
      comments: []
    }))
  };
}

// ==========================================
// PUBLIC PIPELINE ACTIONS
// ==========================================

/**
 * Step 1: Generate Full 20-30 Page Book Outline + Bespoke Cover Art
 */
export async function generateBookOutlineAndCover({
  config,
  prompt,
  customTitle = '',
  genre = 'Fantasy',
  bookFormat = 'novel', // 'novel' | 'picture_book'
  targetPages = 24,
  ageRating = '13+',
  authorName = '',
  tone = 'Atmospheric & Page-Turning',
  artStyle = 'Cinematic Editorial Book Art',
  illustrationDensity = 'key_scenes' // 'every_page' | 'key_scenes' | 'cover_only'
}) {
  const safePages = Math.max(20, Math.min(30, Number(targetPages) || 24));
  const resolvedAuthor = authorName?.trim() || config?.defaultAuthorName || 'Avora Studio AI';

  const systemPrompt = `You are an acclaimed literary architect and art director for Avora Library.
Design a complete, cohesive ${safePages}-page ${bookFormat === 'picture_book' ? 'illustrated storybook' : 'long-form novel'} strictly based on the admin's creative prompt.
Return ONLY valid JSON with this exact schema:
{
  "title": "Compelling Book Title",
  "subtitle": "Short atmospheric subtitle",
  "description": "Engaging 2-3 sentence publisher blurb",
  "tags": ["tag1", "tag2", "tag3", "tag4", "tag5"],
  "setting": "Rich description of the world/setting",
  "characters": [{ "name": "Name", "role": "Brief character arc/role" }],
  "coverPrompt": "Detailed visual prompt for book cover artwork (no text on image)",
  "outline": [
    {
      "pageNumber": 1,
      "act": "Act I: Setup",
      "title": "Chapter/Page Title",
      "summary": "2-sentence concrete plot beat for this page",
      "imagePrompt": "Vivid scene visual prompt for this page's illustration"
    }
  ]
}
CRITICAL: "outline" MUST contain exactly ${safePages} sequential entries numbered 1 through ${safePages} with a satisfying full-book arc (beginning, rising action, midpoint twist, dark night, climax, resolution).`;

  const userPrompt = `Admin Book Prompt: ${prompt}
${customTitle ? `Preferred Title: ${customTitle}` : ''}
Genre: ${genre}
Book Format: ${bookFormat === 'picture_book' ? 'Illustrated Picture Book (20-30 illustrated story spreads)' : 'Long-Form Illustrated Novel (20-30 full pages/chapters)'}
Target Length: Exactly ${safePages} pages
Age Rating: ${ageRating}
Writing Tone: ${tone}
Visual Art Style: ${artStyle}`;

  const { data: llmOutline, providerUsed } = await callConfiguredLlmJson(config, {
    systemPrompt,
    userPrompt,
    maxTokens: 6000
  });

  const fallback = buildFallbackBlueprint({
    prompt,
    customTitle,
    genre,
    bookFormat,
    targetPages: safePages,
    ageRating,
    authorName: resolvedAuthor,
    tone,
    artStyle
  });

  let blueprint = fallback;
  if (llmOutline && llmOutline.title && Array.isArray(llmOutline.outline) && llmOutline.outline.length >= 10) {
    // Normalize exact page count (pad if LLM stopped a few pages short)
    const normalizedOutline = [];
    for (let i = 0; i < safePages; i++) {
      const item = llmOutline.outline[i] || fallback.outline[i];
      normalizedOutline.push({
        pageNumber: i + 1,
        act: item.act || fallback.outline[i].act,
        title: item.title || fallback.outline[i].title,
        summary: item.summary || fallback.outline[i].summary,
        imagePrompt: item.imagePrompt || fallback.outline[i].imagePrompt
      });
    }
    blueprint = {
      title: (customTitle && customTitle.trim()) || llmOutline.title,
      subtitle: llmOutline.subtitle || fallback.subtitle,
      slug: `${slugify((customTitle && customTitle.trim()) || llmOutline.title)}-${Date.now().toString(36).slice(-4)}`,
      author: resolvedAuthor,
      genre,
      ageRating,
      description: llmOutline.description || fallback.description,
      tags: Array.isArray(llmOutline.tags) && llmOutline.tags.length > 0 ? llmOutline.tags.slice(0, 6) : fallback.tags,
      characters: Array.isArray(llmOutline.characters) && llmOutline.characters.length > 0 ? llmOutline.characters : fallback.characters,
      setting: llmOutline.setting || fallback.setting,
      coverPrompt: llmOutline.coverPrompt || fallback.coverPrompt,
      outline: normalizedOutline
    };
  }

  // Generate bespoke Book Cover Artwork immediately
  const coverArtwork = await generateBookArtwork({
    config,
    bookSlug: blueprint.slug,
    kind: 'cover',
    title: blueprint.title,
    author: blueprint.author,
    genre: blueprint.genre,
    subtitle: blueprint.subtitle,
    artStyle,
    imagePrompt: blueprint.coverPrompt,
    pageNumber: 0
  });

  const draft = {
    id: `aibook_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    slug: blueprint.slug,
    title: blueprint.title,
    subtitle: blueprint.subtitle,
    author: blueprint.author,
    genre: blueprint.genre,
    genreSlug: slugify(blueprint.genre),
    ageRating: blueprint.ageRating,
    minAge: ageRating === '18+' ? 18 : ageRating === '16+' ? 16 : ageRating === '13+' ? 13 : ageRating === '7+' ? 7 : 3,
    targetAudience: (ageRating === '3+' || ageRating === '7+') ? 'Kids & Families' : ageRating === '18+' ? 'Mature Readers' : 'Young Adult & General',
    language: 'en',
    bookFormat,
    targetPages: safePages,
    illustrationDensity,
    tone,
    artStyle,
    prompt,
    description: blueprint.description,
    tags: blueprint.tags,
    characters: blueprint.characters,
    setting: blueprint.setting,
    cover: coverArtwork.url,
    coverPrompt: blueprint.coverPrompt,
    coverProvider: coverArtwork.providerUsed,
    outline: blueprint.outline,
    chapters: [], // Populated progressively by writeBookBatch
    pagesWritten: 0,
    illustrationsCount: 1, // Cover included
    wordCount: 0,
    status: 'generating', // 'generating' -> 'in_review' -> 'published'
    providerUsed,
    imageProviderUsed: coverArtwork.providerUsed,
    publishedSlug: null,
    publishedStoryId: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  return draft;
}

/**
 * Step 2: Write a Batch of Pages/Chapters (e.g., 4 pages at a time) + Scene Illustrations
 */
export async function writeBookBatch({ config, draft, startPage = 1, batchSize = 4 }) {
  const totalPages = draft.outline?.length || draft.targetPages || 24;
  const endPage = Math.min(totalPages, startPage + batchSize - 1);
  const batchOutline = (draft.outline || []).slice(startPage - 1, endPage);

  if (batchOutline.length === 0) {
    return { draft, writtenCount: 0, done: true };
  }

  // Build continuity recap from the last 2 written pages
  const recentRecap = (draft.chapters || [])
    .slice(-2)
    .map(ch => {
      if (ch.pages && ch.pages.length > 0) {
        const lastPg = ch.pages[ch.pages.length - 1];
        return `Page ${lastPg.pageNumber}: ${(lastPg.text || '').slice(0, 180)}`;
      }
      const firstPara = (ch.paragraphs || []).find(p => p.text && !p.text.startsWith('#') && !p.text.startsWith('!['))?.text || '';
      return `Page ${ch.number} (${ch.title}): ${firstPara.slice(0, 180)}`;
    })
    .join('\n');

  const isPictureBook = draft.bookFormat === 'picture_book';
  const systemPrompt = isPictureBook
    ? `You are an award-winning children's and illustrated storybook author.
Write rich, warm, rhythmic storybook pages for Pages ${startPage} to ${endPage} of "${draft.title}".
Return ONLY valid JSON:
{
  "pages": [
    {
      "pageNumber": ${startPage},
      "title": "Page title",
      "caption": "Short charming scene caption",
      "text": "Vivid 70-120 word storybook page narrative with dialogue and sensory wonder",
      "moral": "Optional short gentle takeaway (include on milestone pages or leave empty string)",
      "imagePrompt": "Rich storybook illustration prompt for this exact page"
    }
  ]
}`
    : `You are a bestselling novelist writing a substantial, immersive ${totalPages}-page book titled "${draft.title}".
Write Pages/Chapters ${startPage} through ${endPage} with rich literary prose, vivid worldbuilding, dialogue, emotional depth, and continuity.
Each page/chapter MUST contain 5 to 6 full paragraphs (~320-450 words each). You may use "## Subheading" or "> Dialogue quote" sparingly for literary polish.
Return ONLY valid JSON:
{
  "chapters": [
    {
      "pageNumber": ${startPage},
      "title": "Chapter title",
      "imagePrompt": "Vivid scene artwork prompt for this chapter",
      "paragraphs": ["Full literary paragraph 1...", "Full literary paragraph 2...", "..."]
    }
  ]
}`;

  const userPrompt = `Book Title: ${draft.title}
Genre: ${draft.genre} | Age Rating: ${draft.ageRating} | Tone: ${draft.tone}
Original Admin Prompt: ${draft.prompt}
Setting: ${draft.setting}
Characters: ${(draft.characters || []).map(c => `${c.name} (${c.role})`).join('; ')}
${recentRecap ? `Previous Continuity:\n${recentRecap}\n` : ''}
Outline Beats to Write Now (Pages ${startPage} to ${endPage} of ${totalPages}):
${batchOutline.map(o => `- Page ${o.pageNumber} [${o.act}] "${o.title}": ${o.summary}`).join('\n')}`;

  const { data: llmBatch, providerUsed } = await callConfiguredLlmJson(config, {
    systemPrompt,
    userPrompt,
    maxTokens: 6500
  });

  const shouldIllustratePage = (pageNum) => {
    if (draft.illustrationDensity === 'cover_only') return false;
    if (isPictureBook || draft.illustrationDensity === 'every_page') return true;
    // 'key_scenes': Illustrate page 1, every 4th page, and the final page (around 7-9 rich illustrations!)
    return pageNum === 1 || pageNum === totalPages || pageNum % 4 === 0;
  };

  let newIllustrations = 0;

  if (isPictureBook) {
    // Picture books store all 20-30 spreads inside Chapter 1's pages[] array (Avora Picture Book Reader format)
    const existingChapter = draft.chapters?.[0] || {
      id: 101,
      number: 1,
      title: draft.title,
      publishedAt: new Date().toISOString().split('T')[0],
      reads: 0,
      votes: 0,
      emojis: { '🔥': 0, '❤️': 0, '😭': 0, '👏': 0, '😱': 0 },
      pages: []
    };

    const existingPagesMap = new Map((existingChapter.pages || []).map(p => [p.pageNumber, p]));

    for (let i = 0; i < batchOutline.length; i++) {
      const outlineItem = batchOutline[i];
      const pageNum = outlineItem.pageNumber;
      const llmItem = Array.isArray(llmBatch?.pages)
        ? (llmBatch.pages.find(p => Number(p.pageNumber) === pageNum) || llmBatch.pages[i])
        : null;
      const fallbackItem = buildFallbackPageContent({ draft, outlineItem, pageIndex: pageNum - 1 });

      const caption = llmItem?.caption || fallbackItem.caption;
      const text = llmItem?.text || fallbackItem.text;
      const moral = llmItem?.moral !== undefined ? llmItem.moral : fallbackItem.moral;
      const imagePrompt = llmItem?.imagePrompt || outlineItem.imagePrompt;

      let imageUrl = existingPagesMap.get(pageNum)?.image || '';
      if (!imageUrl && shouldIllustratePage(pageNum)) {
        const art = await generateBookArtwork({
          config,
          bookSlug: draft.slug,
          kind: 'illustration',
          title: draft.title,
          genre: draft.genre,
          sceneCaption: caption,
          artStyle: draft.artStyle,
          imagePrompt,
          pageNumber: pageNum
        });
        imageUrl = art.url;
        newIllustrations += 1;
      }

      existingPagesMap.set(pageNum, {
        pageNumber: pageNum,
        title: llmItem?.title || outlineItem.title,
        caption,
        text,
        moral,
        image: imageUrl || draft.cover,
        imagePrompt
      });
    }

    const sortedPages = Array.from(existingPagesMap.values()).sort((a, b) => a.pageNumber - b.pageNumber);
    existingChapter.pages = sortedPages;
    draft.chapters = [existingChapter];
    draft.pagesWritten = sortedPages.length;
  } else {
    // Long-form Illustrated Novel: each page is a full chapter (Pages 1..20-30) with optional bespoke chapter illustration
    const existingMap = new Map((draft.chapters || []).map(c => [Number(c.number), c]));

    for (let i = 0; i < batchOutline.length; i++) {
      const outlineItem = batchOutline[i];
      const pageNum = outlineItem.pageNumber;
      const llmItem = Array.isArray(llmBatch?.chapters)
        ? (llmBatch.chapters.find(c => Number(c.pageNumber) === pageNum) || llmBatch.chapters[i])
        : null;
      const fallbackItem = buildFallbackPageContent({ draft, outlineItem, pageIndex: pageNum - 1 });

      const chTitle = llmItem?.title || outlineItem.title;
      const imagePrompt = llmItem?.imagePrompt || outlineItem.imagePrompt;
      let paragraphs = fallbackItem.paragraphs;

      if (llmItem && Array.isArray(llmItem.paragraphs) && llmItem.paragraphs.length >= 2) {
        paragraphs = llmItem.paragraphs
          .map(p => (typeof p === 'string' ? p : p?.text || ''))
          .filter(Boolean)
          .map((text, idx) => ({
            id: pageNum * 100 + idx + 1,
            text,
            comments: []
          }));
      }

      let illustration = existingMap.get(pageNum)?.illustration || '';
      if (!illustration && shouldIllustratePage(pageNum)) {
        const art = await generateBookArtwork({
          config,
          bookSlug: draft.slug,
          kind: 'illustration',
          title: draft.title,
          genre: draft.genre,
          sceneCaption: `Chapter ${pageNum}: ${chTitle}`,
          artStyle: draft.artStyle,
          imagePrompt,
          pageNumber: pageNum
        });
        illustration = art.url;
        newIllustrations += 1;
      }

      existingMap.set(pageNum, {
        id: 100 + pageNum,
        number: pageNum,
        act: outlineItem.act || '',
        title: chTitle,
        illustration: illustration || '',
        illustrationCaption: illustration ? `Illustration — Chapter ${pageNum}: ${chTitle}` : '',
        imagePrompt,
        publishedAt: new Date().toISOString().split('T')[0],
        reads: 0,
        votes: 0,
        emojis: { '🔥': 0, '❤️': 0, '😭': 0, '👏': 0, '😱': 0 },
        paragraphs
      });
    }

    const sortedChapters = Array.from(existingMap.values()).sort((a, b) => a.number - b.number);
    draft.chapters = sortedChapters;
    draft.pagesWritten = sortedChapters.length;
  }

  draft.illustrationsCount = (Number(draft.illustrationsCount) || 1) + newIllustrations;
  draft.wordCount = computeDraftWordCount(draft);
  if (providerUsed && !providerUsed.includes('Fallback')) {
    draft.providerUsed = providerUsed;
  }

  const done = endPage >= totalPages;
  draft.status = done ? 'in_review' : 'generating';
  draft.updatedAt = new Date().toISOString();

  return {
    draft,
    writtenCount: batchOutline.length,
    nextStartPage: done ? null : endPage + 1,
    done
  };
}

/**
 * Step 3: Admin Targeted AI Rewrite of a Single Chapter or Page
 */
export async function rewriteBookSection({ config, draft, pageNumber, instruction }) {
  const num = Number(pageNumber) || 1;
  const isPictureBook = draft.bookFormat === 'picture_book';

  if (isPictureBook) {
    const pages = draft.chapters?.[0]?.pages || [];
    const target = pages.find(p => Number(p.pageNumber) === num);
    if (!target) throw new Error(`Page ${num} not found in draft.`);

    const { data: llmOut, providerUsed } = await callConfiguredLlmJson(config, {
      systemPrompt: `You are an expert storybook editor. Rewrite this single illustrated page following the admin's exact instruction. Return ONLY valid JSON: { "title": "...", "caption": "...", "text": "...", "moral": "..." }`,
      userPrompt: `Book: "${draft.title}" (${draft.genre}, ${draft.ageRating})
Page ${num} Current Title: ${target.title}
Current Text: ${target.text}
Current Moral: ${target.moral || ''}
Admin Revision Instruction: ${instruction}`,
      maxTokens: 1500
    });

    if (llmOut?.text) {
      target.title = llmOut.title || target.title;
      target.caption = llmOut.caption || target.caption;
      target.text = llmOut.text;
      if (llmOut.moral !== undefined) target.moral = llmOut.moral;
    } else {
      target.text = `${target.text}\n\n[Editorial Expansion — ${instruction.trim()}]: With renewed wonder, the scene deepened as gentle light danced across every detail, bringing new warmth and clarity to the moment.`;
    }

    draft.wordCount = computeDraftWordCount(draft);
    draft.updatedAt = new Date().toISOString();
    return { draft, providerUsed };
  } else {
    const target = (draft.chapters || []).find(c => Number(c.number) === num);
    if (!target) throw new Error(`Chapter ${num} not found in draft.`);

    const currentText = (target.paragraphs || []).map(p => p.text).join('\n\n');
    const { data: llmOut, providerUsed } = await callConfiguredLlmJson(config, {
      systemPrompt: `You are a master fiction editor. Rewrite this chapter strictly following the admin's editorial instruction. Keep it rich and engaging (4-6 paragraphs). Return ONLY valid JSON: { "title": "...", "paragraphs": ["...", "..."] }`,
      userPrompt: `Book: "${draft.title}" (${draft.genre}, ${draft.ageRating}, Tone: ${draft.tone})
Chapter ${num} Current Title: ${target.title}
Current Content:
${currentText}

Admin Editorial Instruction: ${instruction}`,
      maxTokens: 3000
    });

    if (llmOut && Array.isArray(llmOut.paragraphs) && llmOut.paragraphs.length > 0) {
      target.title = llmOut.title || target.title;
      target.paragraphs = llmOut.paragraphs.map((text, idx) => ({
        id: num * 100 + idx + 1,
        text: typeof text === 'string' ? text : text?.text || '',
        comments: []
      })).filter(p => p.text.trim().length > 0);
    } else {
      target.paragraphs = [
        ...(target.paragraphs || []),
        {
          id: num * 100 + (target.paragraphs?.length || 0) + 1,
          text: `Reflecting the revised direction (${instruction.trim()}), the atmosphere in the room shifted decisively. Every unspoken tension sharpened into focus, giving the scene a deeper resonance before the chapter turned toward its next revelation.`,
          comments: []
        }
      ];
    }

    draft.wordCount = computeDraftWordCount(draft);
    draft.updatedAt = new Date().toISOString();
    return { draft, providerUsed };
  }
}

/**
 * Step 4: Convert Reviewed/Edited AI Draft -> Live Avora Library Story Object
 */
export function convertDraftToAvoraStory(draft) {
  const isPictureBook = draft.bookFormat === 'picture_book';
  const finalSlug = draft.publishedSlug || draft.slug || slugify(draft.title);
  const storyId = draft.publishedStoryId || `ai_${Date.now()}`;
  const today = new Date().toISOString().split('T')[0];

  let chapters = [];
  if (isPictureBook) {
    const baseChapter = draft.chapters?.[0] || { id: 101, number: 1, title: draft.title, pages: [] };
    chapters = [{
      ...baseChapter,
      id: baseChapter.id || 101,
      number: 1,
      title: baseChapter.title || draft.title,
      publishedAt: today,
      reads: baseChapter.reads || 0,
      votes: baseChapter.votes || 0,
      emojis: baseChapter.emojis || { '🔥': 0, '❤️': 0, '😭': 0, '👏': 0, '😱': 0 },
      pages: (baseChapter.pages || []).map((pg, idx) => ({
        pageNumber: idx + 1,
        title: pg.title || `Page ${idx + 1}`,
        caption: pg.caption || pg.title || `Page ${idx + 1}`,
        text: pg.text || '',
        moral: pg.moral || '',
        image: pg.image || draft.cover
      }))
    }];
  } else {
    chapters = (draft.chapters || []).map((ch, idx) => {
      const paras = (ch.paragraphs || []).map((p, pIdx) => ({
        id: p.id || ((idx + 1) * 100 + pIdx + 1),
        text: typeof p === 'string' ? p : (p.text || ''),
        comments: Array.isArray(p.comments) ? p.comments : []
      })).filter(p => p.text.trim().length > 0);

      // Inject chapter illustration at top of chapter paragraphs if not already embedded
      const hasInlineImg = paras.some(p => p.text.trim().startsWith('!['));
      if (ch.illustration && !hasInlineImg) {
        paras.unshift({
          id: (idx + 1) * 100,
          text: `![${ch.illustrationCaption || `Chapter ${idx + 1}: ${ch.title}`}](${ch.illustration})`,
          comments: []
        });
      }

      return {
        id: ch.id || (101 + idx),
        number: idx + 1,
        title: ch.title || `Chapter ${idx + 1}`,
        illustration: ch.illustration || '',
        publishedAt: ch.publishedAt || today,
        reads: ch.reads || 0,
        votes: ch.votes || 0,
        emojis: ch.emojis || { '🔥': 0, '❤️': 0, '😭': 0, '👏': 0, '😱': 0 },
        paragraphs: paras
      };
    });
  }

  return {
    id: storyId,
    slug: finalSlug,
    title: draft.title || 'Untitled AI Book',
    author: draft.author || 'Avora Studio AI',
    authorUsername: slugify(draft.author || 'avora-studio').replace(/-/g, ''),
    authorAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    genre: draft.genre || 'Fantasy',
    genreSlug: draft.genreSlug || slugify(draft.genre || 'Fantasy'),
    cover: draft.cover || '',
    description: draft.description || '',
    status: 'completed',
    language: draft.language || 'en',
    maturity: draft.ageRating === '18+' ? 'mature' : 'everyone',
    ageRating: draft.ageRating || '13+',
    minAge: Number(draft.minAge) || (draft.ageRating === '18+' ? 18 : draft.ageRating === '16+' ? 16 : draft.ageRating === '13+' ? 13 : 3),
    contentType: isPictureBook ? 'picture_book' : 'story',
    targetAudience: draft.targetAudience || (isPictureBook ? 'Kids & Families' : 'Young Adult'),
    length: `${draft.targetPages || chapters.length} Pages`,
    isOriginal: draft.isOriginal !== undefined ? Boolean(draft.isOriginal) : true,
    isEditorsPick: Boolean(draft.isEditorsPick),
    isTrending: Boolean(draft.isTrending),
    reads: Number(draft.reads) || 1,
    votes: Number(draft.votes) || 1,
    commentsCount: 0,
    lastUpdated: 'Just now',
    tags: Array.isArray(draft.tags) ? draft.tags : [],
    copyright: 'All Rights Reserved',
    aiGenerated: true,
    aiDraftId: draft.id,
    chapters
  };
}
