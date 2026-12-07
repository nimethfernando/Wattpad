#!/usr/bin/env node
/**
 * Avora Library — Automated Hostinger Static Export Build Script
 *
 * 1. Optionally bakes live MySQL/MariaDB stories & CMS config (connectionLimit: 1) into staticSnapshot.json.
 * 2. Extracts any large inline base64 data:image URIs into dedicated static image files (prevents bloated HTML).
 * 3. Temporarily excludes server-only paths (middleware.js, app/api) and enforces force-static on sitemap.js.
 * 4. Runs `STATIC_EXPORT=true next build` generating ./out.
 * 5. Bundles hostinger/.htaccess + hostinger/api/*.php into ./out and normalizes /404.html.
 * 6. Always restores the working tree cleanly inside finally{} (even on error or SIGINT).
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'out');
const BACKUP_DIR = path.join(ROOT, '.hostinger-build-backup');
const SNAPSHOT_PATH = path.join(ROOT, 'lib', 'staticSnapshot.json');
const SITEMAP_PATH = path.join(ROOT, 'app', 'sitemap.js');
const PUBLIC_EXPORTED_IMAGES = path.join(ROOT, 'public', 'images', 'exported-stories');
const PUBLIC_AI_MEDIA = path.join(ROOT, 'public', 'ai-media');

const restoredState = {
  done: false,
  movedPaths: [], // { from, to }
  originalSnapshot: null,
  originalSitemap: null,
  createdPublicDirs: [],
};

function log(msg) {
  console.log(`\x1b[36m[build:hostinger]\x1b[0m ${msg}`);
}

function warn(msg) {
  console.warn(`\x1b[33m[build:hostinger]\x1b[0m ${msg}`);
}

function safeMoveOut(srcRel, backupName) {
  const src = path.join(ROOT, srcRel);
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const dst = path.join(BACKUP_DIR, backupName);
  if (fs.existsSync(dst)) {
    fs.rmSync(dst, { recursive: true, force: true });
  }
  fs.cpSync(src, dst, { recursive: true });
  fs.rmSync(src, { recursive: true, force: true });
  restoredState.movedPaths.push({ original: src, backup: dst });
  log(`Temporarily excluded server-only path: ${srcRel}`);
}

function restoreWorkingTree() {
  if (restoredState.done) return;
  restoredState.done = true;

  log('Restoring workspace...');

  for (const item of [...restoredState.movedPaths].reverse()) {
    try {
      if (fs.existsSync(item.backup)) {
        if (fs.existsSync(item.original)) {
          fs.rmSync(item.original, { recursive: true, force: true });
        }
        fs.mkdirSync(path.dirname(item.original), { recursive: true });
        fs.cpSync(item.backup, item.original, { recursive: true });
      }
    } catch (err) {
      warn(`Failed restoring ${item.original}: ${err.message}`);
    }
  }

  if (restoredState.originalSnapshot !== null) {
    try {
      fs.writeFileSync(SNAPSHOT_PATH, restoredState.originalSnapshot, 'utf-8');
    } catch (err) {
      warn(`Failed restoring staticSnapshot.json: ${err.message}`);
    }
  }

  if (restoredState.originalSitemap !== null) {
    try {
      fs.writeFileSync(SITEMAP_PATH, restoredState.originalSitemap, 'utf-8');
    } catch (err) {
      warn(`Failed restoring app/sitemap.js: ${err.message}`);
    }
  }

  for (const dir of restoredState.createdPublicDirs) {
    try {
      if (fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    } catch {}
  }

  try {
    const pubImagesDir = path.join(ROOT, 'public', 'images');
    if (fs.existsSync(pubImagesDir) && fs.readdirSync(pubImagesDir).length === 0) {
      fs.rmdirSync(pubImagesDir);
    }
  } catch {}

  try {
    if (fs.existsSync(BACKUP_DIR)) {
      fs.rmSync(BACKUP_DIR, { recursive: true, force: true });
    }
  } catch {}

  log('Workspace restored cleanly.');
}

process.on('SIGINT', () => {
  restoreWorkingTree();
  process.exit(130);
});
process.on('SIGTERM', () => {
  restoreWorkingTree();
  process.exit(143);
});

function loadEnvVarsIfPresent() {
  const envVars = { ...process.env };
  for (const fname of ['.env', '.env.local']) {
    const fpath = path.join(ROOT, fname);
    if (!fs.existsSync(fpath)) continue;
    const lines = fs.readFileSync(fpath, 'utf-8').split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const key = m[1];
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!envVars[key]) {
        envVars[key] = val;
      }
    }
  }
  return envVars;
}

function extractBase64Image(dataUri, destDir, webBasePath, namePrefix) {
  if (typeof dataUri !== 'string' || !dataUri.startsWith('data:image/')) return dataUri;
  const match = dataUri.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return dataUri;

  let ext = match[1].toLowerCase().replace('+xml', '');
  if (ext === 'jpeg') ext = 'jpg';
  if (ext === 'svg+xml') ext = 'svg';
  const buf = Buffer.from(match[2], 'base64');
  const hash = crypto.createHash('md5').update(buf).digest('hex').slice(0, 10);
  const safePrefix = String(namePrefix || 'img').toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 40) || 'img';
  const fileName = `${safePrefix}-${hash}.${ext}`;

  fs.mkdirSync(destDir, { recursive: true });
  fs.writeFileSync(path.join(destDir, fileName), buf);
  return `${webBasePath}/${fileName}`;
}

function optimizeStaticSnapshotMedia(snapshot) {
  let extractedCount = 0;

  const rewriteMediaUrl = (val, prefix) => {
    if (typeof val !== 'string' || !val) return val;
    if (val.startsWith('data:image/') && val.length > 2048) {
      if (!restoredState.createdPublicDirs.includes(PUBLIC_EXPORTED_IMAGES)) {
        restoredState.createdPublicDirs.push(PUBLIC_EXPORTED_IMAGES);
      }
      extractedCount++;
      return extractBase64Image(val, PUBLIC_EXPORTED_IMAGES, '/images/exported-stories', prefix);
    }
    if (val.startsWith('/api/ai-books/media/')) {
      const mediaId = val.replace('/api/ai-books/media/', '').replace(/[^a-zA-Z0-9._-]/g, '');
      const binSrc = path.join(ROOT, 'data', 'ai-media', `${mediaId}.bin`);
      if (fs.existsSync(binSrc)) {
        fs.mkdirSync(PUBLIC_AI_MEDIA, { recursive: true });
        if (!restoredState.createdPublicDirs.includes(PUBLIC_AI_MEDIA)) {
          restoredState.createdPublicDirs.push(PUBLIC_AI_MEDIA);
        }
        fs.copyFileSync(binSrc, path.join(PUBLIC_AI_MEDIA, mediaId));
        extractedCount++;
        return `/ai-media/${mediaId}`;
      }
    }
    return val;
  };

  if (Array.isArray(snapshot.stories)) {
    snapshot.stories = snapshot.stories.map((story) => {
      const slug = story.slug || story.id || 'story';
      const updated = {
        ...story,
        cover: rewriteMediaUrl(story.cover, `${slug}-cover`),
        authorAvatar: rewriteMediaUrl(story.authorAvatar, `${slug}-avatar`),
      };
      if (Array.isArray(updated.chapters)) {
        updated.chapters = updated.chapters.map((ch, cIdx) => {
          const nextCh = {
            ...ch,
            illustration: rewriteMediaUrl(ch.illustration, `${slug}-ch${cIdx + 1}`),
          };
          if (Array.isArray(nextCh.pages)) {
            nextCh.pages = nextCh.pages.map((pg, pIdx) => ({
              ...pg,
              image: rewriteMediaUrl(pg.image, `${slug}-pg${pIdx + 1}`),
            }));
          }
          if (Array.isArray(nextCh.paragraphs)) {
            nextCh.paragraphs = nextCh.paragraphs.map((p, pIdx) => {
              if (typeof p?.text === 'string' && p.text.includes('/api/ai-books/media/')) {
                const match = p.text.match(/\!\[(.*?)\]\((\/api\/ai-books\/media\/[^)]+)\)/);
                if (match) {
                  const rewritten = rewriteMediaUrl(match[2], `${slug}-p${pIdx}`);
                  return { ...p, text: `![${match[1]}](${rewritten})` };
                }
              }
              return p;
            });
          }
          return nextCh;
        });
      }
      return updated;
    });
  }

  if (snapshot.cmsConfig && typeof snapshot.cmsConfig === 'object') {
    if (snapshot.cmsConfig.branding?.logoUrl) {
      snapshot.cmsConfig.branding.logoUrl = rewriteMediaUrl(snapshot.cmsConfig.branding.logoUrl, 'brand-logo');
    }
    if (snapshot.cmsConfig.pwaSection?.qrCodeImageUrl) {
      snapshot.cmsConfig.pwaSection.qrCodeImageUrl = rewriteMediaUrl(snapshot.cmsConfig.pwaSection.qrCodeImageUrl, 'pwa-qr');
    }
  }

  return extractedCount;
}

async function prepareDatabaseSnapshot(envVars) {
  const snapshot = { stories: [], cmsConfig: null };

  // 1. Read local data/db-store.json fallback if present
  const localStoreFile = path.join(ROOT, 'data', 'db-store.json');
  const deletedSet = new Set(['test-story', '1791534786480']);

  if (fs.existsSync(localStoreFile)) {
    try {
      const store = JSON.parse(fs.readFileSync(localStoreFile, 'utf-8'));
      if (Array.isArray(store.deletedStories)) {
        store.deletedStories.forEach(d => deletedSet.add(String(d)));
      }
      if (Array.isArray(store.stories)) {
        snapshot.stories = store.stories.filter(s => s && !deletedSet.has(String(s.slug)) && !deletedSet.has(String(s.id)));
      }
      if (store.cmsConfig) {
        snapshot.cmsConfig = store.cmsConfig;
      }
    } catch {}
  }

  // 2. Optionally query MySQL/MariaDB if credentials exist (using connectionLimit: 1)
  const hasDbCreds = Boolean(envVars.DATABASE_URL || (envVars.DB_HOST && envVars.DB_USER && envVars.DB_NAME));
  if (hasDbCreds) {
    let conn = null;
    try {
      const mysql = require('mysql2/promise');
      const connConfig = envVars.DATABASE_URL
        ? { uri: envVars.DATABASE_URL, connectTimeout: 4500 }
        : {
            host: envVars.DB_HOST,
            port: Number(envVars.DB_PORT || 3306),
            user: envVars.DB_USER,
            password: envVars.DB_PASSWORD || '',
            database: envVars.DB_NAME,
            connectTimeout: 4500,
          };

      conn = await mysql.createConnection(connConfig);

      const [storyRows] = await conn.query(`
        SELECT id, slug, title, author, author_username as authorUsername, author_avatar as authorAvatar,
               genre, genre_slug as genreSlug, cover, description, status, language, maturity,
               age_rating as ageRating, min_age as minAge, content_type as contentType,
               target_audience as targetAudience, is_original as isOriginal,
               is_editors_pick as isEditorsPick, is_trending as isTrending,
               \`reads\`, \`votes\`, comments_count as commentsCount, chapters_json, tags_json, copyright
        FROM avora_stories
        ORDER BY \`reads\` DESC
      `).catch(() => [[]]);

      if (Array.isArray(storyRows) && storyRows.length > 0) {
        const dbStories = storyRows
          .map(r => ({
            ...r,
            id: isNaN(Number(r.id)) ? r.id : Number(r.id),
            isOriginal: Boolean(r.isOriginal),
            isEditorsPick: Boolean(r.isEditorsPick),
            isTrending: Boolean(r.isTrending),
            reads: Number(r.reads) || 0,
            votes: Number(r.votes) || 0,
            commentsCount: Number(r.commentsCount) || 0,
            chapters: r.chapters_json ? JSON.parse(r.chapters_json) : [],
            tags: r.tags_json ? JSON.parse(r.tags_json) : [],
          }))
          .filter(s => !deletedSet.has(String(s.slug)) && !deletedSet.has(String(s.id)));

        const map = new Map();
        snapshot.stories.forEach(s => map.set(String(s.slug || s.id), s));
        dbStories.forEach(s => map.set(String(s.slug || s.id), { ...(map.get(String(s.slug || s.id)) || {}), ...s }));
        snapshot.stories = Array.from(map.values());
        log(`Baked ${dbStories.length} published stories from MySQL into static snapshot.`);
      }

      const [cmsRows] = await conn.query(`SELECT config_json FROM avora_cms_config WHERE id = 'active' LIMIT 1;`).catch(() => [[]]);
      if (Array.isArray(cmsRows) && cmsRows[0]?.config_json) {
        snapshot.cmsConfig = typeof cmsRows[0].config_json === 'string'
          ? JSON.parse(cmsRows[0].config_json)
          : cmsRows[0].config_json;
        log('Baked active CMS configuration from MySQL.');
      }
    } catch (err) {
      warn(`DB bake skipped (${err.message}); using local repository seed data.`);
    } finally {
      if (conn) {
        await conn.end().catch(() => {});
      }
    }
  } else {
    log('No DB credentials set — building clean static snapshot from seed dataset.');
  }

  const extractedCount = optimizeStaticSnapshotMedia(snapshot);
  if (extractedCount > 0) {
    log(`Extracted ${extractedCount} inline/media assets into static files.`);
  }

  restoredState.originalSnapshot = fs.existsSync(SNAPSHOT_PATH)
    ? fs.readFileSync(SNAPSHOT_PATH, 'utf-8')
    : '{\n  "stories": [],\n  "cmsConfig": null\n}\n';
  fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(snapshot, null, 2), 'utf-8');
}

function patchSitemapForStaticExport() {
  if (!fs.existsSync(SITEMAP_PATH)) return;
  const orig = fs.readFileSync(SITEMAP_PATH, 'utf-8');
  restoredState.originalSitemap = orig;
  if (!orig.includes('force-static')) {
    fs.writeFileSync(SITEMAP_PATH, `${orig.replace(/(import[^\n]+\n)+/, "$&\nexport const dynamic = 'force-static';\n")}`, 'utf-8');
    if (!fs.readFileSync(SITEMAP_PATH, 'utf-8').includes('force-static')) {
      fs.writeFileSync(SITEMAP_PATH, `export const dynamic = 'force-static';\n${orig}`, 'utf-8');
    }
  }
}

function extractInlineImagesFromHtmlTree(dir, assetsOutDir) {
  let count = 0;
  function walk(curr) {
    for (const entry of fs.readdirSync(curr, { withFileTypes: true })) {
      const full = path.join(curr, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.html')) {
        let html = fs.readFileSync(full, 'utf-8');
        let changed = false;
        html = html.replace(/data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]{4096,}/g, (match) => {
          changed = true;
          count++;
          return extractBase64Image(match, assetsOutDir, '/images/exported-assets', 'inline');
        });
        if (changed) {
          fs.writeFileSync(full, html, 'utf-8');
        }
      }
    }
  }
  if (fs.existsSync(dir)) walk(dir);
  return count;
}

function copyHostingerRuntimeFiles() {
  const hostingerDir = path.join(ROOT, 'hostinger');

  const htaccessSrc = path.join(hostingerDir, '.htaccess');
  if (fs.existsSync(htaccessSrc)) {
    fs.copyFileSync(htaccessSrc, path.join(OUT_DIR, '.htaccess'));
    log('Bundled hostinger/.htaccess -> out/.htaccess');
  }

  const phpApiSrc = path.join(hostingerDir, 'api');
  if (fs.existsSync(phpApiSrc)) {
    fs.cpSync(phpApiSrc, path.join(OUT_DIR, 'api'), { recursive: true });
    log('Bundled Hostinger PHP API handlers -> out/api/*.php');
  }

  // Ensure /404.html exists at root for Apache ErrorDocument 404 /404.html
  const root404 = path.join(OUT_DIR, '404.html');
  const folder404 = path.join(OUT_DIR, '404', 'index.html');
  if (!fs.existsSync(root404) && fs.existsSync(folder404)) {
    fs.copyFileSync(folder404, root404);
    log('Normalized out/404/index.html -> out/404.html');
  }
}

function auditOutBundle() {
  let fileCount = 0;
  let totalBytes = 0;
  let largestHtml = { file: '', bytes: 0 };

  function walk(curr) {
    for (const entry of fs.readdirSync(curr, { withFileTypes: true })) {
      const full = path.join(curr, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else {
        const st = fs.statSync(full);
        fileCount++;
        totalBytes += st.size;
        if (entry.name.endsWith('.html') && st.size > largestHtml.bytes) {
          largestHtml = { file: path.relative(OUT_DIR, full), bytes: st.size };
        }
      }
    }
  }
  walk(OUT_DIR);

  const requiredFiles = [
    'index.html',
    '404.html',
    'sitemap.xml',
    'robots.txt',
    '.htaccess',
    'api/inquiries.php',
    'api/newsletter.php',
    'api/forgot-password.php',
  ];
  const missing = requiredFiles.filter(f => !fs.existsSync(path.join(OUT_DIR, f)));
  if (missing.length > 0) {
    throw new Error(`Missing required files in ./out bundle: ${missing.join(', ')}`);
  }

  const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);
  const largestKb = (largestHtml.bytes / 1024).toFixed(1);
  console.log('');
  console.log('==============================================================');
  console.log(' Hostinger Static Bundle Audit Passed');
  console.log('--------------------------------------------------------------');
  console.log(` Output directory : ./out`);
  console.log(` Total files      : ${fileCount}`);
  console.log(` Bundle size      : ${totalMb} MB`);
  console.log(` Largest HTML     : ${largestHtml.file} (${largestKb} KB)`);
  console.log('==============================================================');
}

async function main() {
  const startTime = Date.now();
  const envVars = loadEnvVarsIfPresent();

  try {
    log('Starting Avora Library Hostinger static export...');

    // Clean old .next and out directories
    for (const dir of ['.next', 'out']) {
      const full = path.join(ROOT, dir);
      if (fs.existsSync(full)) {
        fs.rmSync(full, { recursive: true, force: true });
      }
    }

    // 1. Prepare optional DB snapshot & extract inline images
    await prepareDatabaseSnapshot(envVars);

    // 2. Temporarily exclude server-only files incompatible with `output: 'export'`
    safeMoveOut('middleware.js', 'middleware.js');
    safeMoveOut('app/api', 'app-api');

    // 3. Patch sitemap.js with force-static during export
    patchSitemapForStaticExport();

    // 4. Execute Next.js static export build
    log('Running Next.js static export (STATIC_EXPORT=true next build)...');
    const nextBin = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next');
    const buildResult = spawnSync(process.execPath, [nextBin, 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        STATIC_EXPORT: 'true',
        NEXT_PUBLIC_STATIC_EXPORT: 'true',
      },
    });

    if (buildResult.status !== 0) {
      throw new Error(`Next.js static build failed with exit code ${buildResult.status}`);
    }

    // 5. Extract any oversized inline data URIs left in exported HTML
    const inlineFixed = extractInlineImagesFromHtmlTree(OUT_DIR, path.join(OUT_DIR, 'images', 'exported-assets'));
    if (inlineFixed > 0) {
      log(`Extracted ${inlineFixed} oversized inline HTML images to out/images/exported-assets/.`);
    }

    // 6. Bundle Hostinger .htaccess + PHP endpoints + 404 normalization
    copyHostingerRuntimeFiles();

    // 7. Verify exported bundle
    auditOutBundle();

    const elapsedSec = ((Date.now() - startTime) / 1000).toFixed(1);
    log(`Completed in ${elapsedSec}s!`);
  } finally {
    restoreWorkingTree();
  }
}

main().catch((err) => {
  console.error(`\x1b[31m[build:hostinger] ERROR:\x1b[0m ${err.message}`);
  restoreWorkingTree();
  process.exit(1);
});
