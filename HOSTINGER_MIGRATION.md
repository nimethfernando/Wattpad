# Migrating Avora Library Frontend from Vercel to Hostinger (Non-Admin Shared Hosting + GitHub Actions CI/CD)

This guide explains how Avora Library builds as a static frontend (`./out`) for **Hostinger Shared Hosting** using a **non-admin sub-FTP (or SFTP) account**, with automated deployments via **GitHub Actions**.

---

## 1. Architecture Overview

| Concern | Local Dev / Vercel (`npm run build`) | Hostinger Static (`npm run build:hostinger`) |
| :--- | :--- | :--- |
| **Output Mode** | Full-stack Node.js Next.js App | Static HTML/JS/CSS (`output: 'export'`, `trailingSlash: true`) in `./out/` |
| **Routing & Redirects** | `middleware.js` + `next.config.js` redirects | `hostinger/.htaccess` (HTTPS, canonical `www`, SPA fallbacks, 404s) |
| **Dynamic Slugs** (`/story/[slug]`, `/read/[slug]`, `/blog/[slug]`, `/profile/[username]`) | On-demand SSR/CSR | Pre-rendered static HTML for all known slugs + `_` fallback shell via `.htaccess` |
| **Forms** (Contact, Newsletter, Password Reset) | Next.js `/api/contact`, `/api/newsletter`, `/api/auth/forgot-password` | Hostinger built-in PHP runtime: `/api/inquiries.php`, `/api/newsletter.php`, `/api/forgot-password.php` |
| **Auth / Reading Library** | NextAuth + MySQL + `localStorage` | Browser `localStorage` + cookies (NextAuth `/api/auth/*` calls cleanly disabled in static mode so zero 404 errors occur) |

---

## 2. Step-by-Step Instructions for GitHub Setup

Because your Hostinger hosting account is **not the main admin account**, ask the Hostinger account owner to create a **Sub-FTP Account** pointing directly to the site's `public_html` directory (they do **not** need to give you hPanel admin login access).

### Step A: Ask the Hostinger Account Owner For These 3 Details
1. **FTP Hostname / Server IP** (e.g., `ftp.yourdomain.com` or `185.x.x.x`)
2. **FTP Username** (e.g., `u123456789.deploy`)
3. **FTP Password**
4. **Target Directory Path** (ask whether the FTP user lands directly inside `/` = `public_html`, or needs `/public_html/`)

---

### Step B: Add Secrets in GitHub Repository

1. Open your GitHub repository (`nimethfernando/Wattpad`).
2. Click **Settings** (top repository tab).
3. In the left sidebar under **Security**, expand **Secrets and variables** → click **Actions**.
4. Under the **Secrets** tab, click **New repository secret** for each required secret:

| Secret Name | Required? | Value / Example |
| :--- | :--- | :--- |
| `FTP_SERVER` | **Required** | Hostinger FTP IP or hostname (e.g. `185.xxx.xxx.xxx` or `ftp.avoralibrary.com`) |
| `FTP_USERNAME` | **Required** | Your sub-FTP username (e.g. `u123456789.deploy`) |
| `FTP_PASSWORD` | **Required** | Your sub-FTP password |
| `FTP_SERVER_DIR` | Recommended | `/` if the sub-FTP account is scoped straight to `public_html`, OR `/public_html/` for main FTP accounts |
| `FTP_PROTOCOL` | Optional | `ftps` *(default, port 21)*, `ftp` *(port 21)*, or `sftp` *(port 65002)* |
| `FTP_PORT` | Optional | `21` *(FTPS/FTP)* or `65002` *(SFTP)* |
| `DATABASE_URL` *(or `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`)* | Optional | If set, GitHub Actions connects with 1 connection during build to bake your latest MySQL stories & CMS branding into the static export automatically |

---

### Step C: Optional Repository Variables (Public Site URL)

Still under **Settings → Secrets and variables → Actions**, switch to the **Variables** tab *(optional)*:
- `NEXT_PUBLIC_APP_URL`: `https://www.avoralibrary.com` *(defaults to `https://www.avoralibrary.com`)*
- `NEXT_PUBLIC_APP_NAME`: `Avora Library`

---

### Step D: Trigger Your First Automated Deploy

1. Go to the **Actions** tab in your GitHub repository.
2. Select **Deploy Static Frontend to Hostinger**.
3. If a run paused earlier before you added secrets, click **Re-run all jobs** — or click **Run workflow** → **Run workflow**.
4. From now on, **every `git push` to `main` automatically builds `./out/` and syncs only changed files to Hostinger**, while preserving Hostinger's `.well-known/` (SSL certificates), `cgi-bin/`, and `api/_submissions/` (saved form inquiries).

---

## 3. Switch DNS from Vercel to Hostinger (Final Go-Live Step)

Once the **Actions** workflow succeeds and files appear in `public_html`:
1. Ask the domain / Hostinger owner to verify SSL (HTTPS) is issued on Hostinger.
2. In your Domain DNS settings, update:
   - **`A` record (`@`)** → Point from Vercel's IP to **Hostinger Server IP**
   - **`CNAME` record (`www`)** (or `A` record `www`) → Point to `avoralibrary.com` / **Hostinger Server IP**
3. Keep Vercel active as a warm fallback for 24–48 hours while DNS propagates globally.

---

## 4. Local Testing Commands

```bash
# 1. Normal local development (with Next.js API routes & hot reload)
npm run dev

# 2. Test normal full-stack production build (Vercel / Node)
npm run build

# 3. Test Hostinger static export bundle locally (creates ./out with .htaccess + PHP)
npm run build:hostinger
```
