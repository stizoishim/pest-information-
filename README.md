# CropCare AI (AI Pest Information Assistant)

An educational agricultural pest information web application built with **React + Vite + Tailwind CSS**, **FastAPI**, **Google Gemini (and configurable OpenAI)**, **Web Speech API Voice Assistant**, and **Supabase PostgreSQL** persistent conversation history.

---

## Features
- **Agricultural AI Chatbot:** Multi-turn educational guidance on crop pests, symptoms, and Integrated Pest Management (IPM) using Google Gemini (`gemini-3.5-flash-lite`) or OpenAI (`AI_PROVIDER` toggle).
- **AI Crop Image Analysis:** Drag-and-drop / file upload (`JPG`, `JPEG`, `PNG`, `WEBP` up to 5 MB) returning structured visual observations, possible identifications, uncertainty explanations, IPM recommendations, and expert consultation guidance without permanently storing uploaded image bytes.
- **Voice Assistant:** Browser speech-to-text microphone input, read-aloud TTS playback (`Listen / Pause / Resume / Stop` + speed control), and 5 language options (`English (India)`, `Hindi`, `Kannada`, `Tamil`, `Telugu`).
- **Pest Library & Crop Guides:** Searchable educational pest and crop directories with dark and light theme modes.
- **Persistent Conversation History (Phase 6.1):** Supabase PostgreSQL persistence protected by signed anonymous client tokens.

---

## Project Structure

- `frontend/` — React 19 + Vite + Tailwind CSS v4 frontend
- `backend/` — Python FastAPI backend
- `backend/supabase/migrations/001_conversations_and_messages.sql` — Supabase PostgreSQL schema migration

---

## 1. Supabase SQL Migration Setup

1. Open your **Supabase Dashboard** and navigate to **SQL Editor**.
2. Copy and run the contents of `backend/supabase/migrations/001_conversations_and_messages.sql`.
3. This creates:
   - `public.conversations` (`id`, `client_id`, `title`, `language`, `created_at`, `updated_at`)
   - `public.messages` (`id`, `conversation_id`, `role`, `content`, `model`, `provider`, `structured_analysis`, `image_filename`, `created_at`) with `ON DELETE CASCADE`
   - Indexes for per-client listing and chronological message loading
   - Row-Level Security (`RLS`) enabled on both tables so unauthenticated browser keys cannot query rows directly

> **Important:** Raw image bytes and base64 image previews are never stored in Supabase or browser `localStorage`.

---

## 2. Environment Variables

### Backend (`backend/.env`)
Copy `backend/.env.example` to `backend/.env` and configure:

- `AI_PROVIDER` — `"gemini"` (default) or `"openai"`
- `GEMINI_API_KEY` — Your Google AI Studio API key (backend-only)
- `GEMINI_MODEL` — e.g., `gemini-3.5-flash-lite`
- `OPENAI_API_KEY` / `OPENAI_MODEL` — Optional if switching `AI_PROVIDER=openai`
- `SUPABASE_URL` — Your Supabase base project URL (e.g. `https://<project-ref>.supabase.co`)
- `SUPABASE_SERVICE_ROLE_KEY` — Your Supabase secret/service-role key (backend-only; **never** expose to frontend)
- `CLIENT_TOKEN_SECRET` — Dedicated server-side HMAC signing secret for anonymous client tokens
- `CLIENT_TOKEN_TTL_SECONDS` — Token lifetime in seconds (default `2592000` / 30 days)
- `CORS_ORIGINS` — Comma-separated allowed frontend URLs (e.g. `http://localhost:5173,http://127.0.0.1:5173`)

### Generating `CLIENT_TOKEN_SECRET`
Run the following Python command and paste the output into `CLIENT_TOKEN_SECRET=` in `backend/.env`:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

### Frontend (`frontend/.env`)
Copy `frontend/.env.example` to `frontend/.env`:

- `VITE_API_BASE_URL` — Backend base URL (default `http://127.0.0.1:8000`)

---

## 3. How Signed Anonymous Ownership Works

CropCare AI persists conversations per browser without forcing user registration:

1. On first protected API request, the frontend calls `POST /api/client/token`.
2. The backend generates an opaque `client_id` (`cli_<uuid>`) and signs it with `CLIENT_TOKEN_SECRET` using HMAC-SHA256 (`v1.<payload>.<signature>`).
3. The frontend stores only the signed bearer token in `localStorage` and sends `Authorization: Bearer <token>` on `/api/conversations`, `/api/chat*`, and `/api/analyze-image`.
4. Every read, create, message, and delete endpoint verifies the token signature and checks `conversations.client_id === authenticated_client_id` before returning or modifying data. Raw client IDs supplied by the browser are never trusted.
5. When `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are absent in local dev, `ConversationRepository` falls back to an in-memory ownership-enforced store; when Supabase is configured, failed DB writes fail explicitly (`503 database_unavailable`) rather than silently dropping messages.

---

## 4. Running Locally

### Backend
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Frontend
```powershell
cd frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### Tests & Build
```powershell
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests -v

cd ..\frontend
npm run build
npm test
```

---

## 5. Production Security Hardening (Phase 6.3)

### Production Environment Validation
When `APP_ENV=production`, the FastAPI backend validates required settings on startup and fails safely if any are missing or insecure:
- `CLIENT_TOKEN_SECRET` (minimum 32 characters)
- Active AI provider API key (`GEMINI_API_KEY` or `OPENAI_API_KEY`)
- `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`
- Explicit `CORS_ORIGINS` (and/or `FRONTEND_URL`) using `https://` for non-local origins; wildcard `*` is always rejected
- Swagger UI (`/docs`), ReDoc (`/redoc`), and OpenAPI schema (`/openapi.json`) are automatically disabled when `APP_ENV=production`
- Security response headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`) are enabled on all responses, plus `Cache-Control: no-store` on `/api/*` in production
- `VITE_API_BASE_URL` in production builds requires `https://` for non-localhost backends (ensuring HTTPS secure-context operation for Web Speech voice features as well)

### Reverse-Proxy & Rate Limiting Configuration
- Do **not** blindly enable `TRUST_PROXY_HEADERS=true` when directly exposed to the internet; enable it only behind a trusted reverse proxy and restrict `TRUSTED_PROXY_IPS` to your proxy/load-balancer IPs or CIDRs (default `127.0.0.1,::1`).
- Recommended production Uvicorn launch command behind a reverse proxy (replace `<PROXY_IPS>` with your platform's proxy CIDR/IP list, or `127.0.0.1` for local Nginx/Caddy):

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers --forwarded-allow-ips="127.0.0.1"
```

### Repository Secret Hygiene
- `.gitignore` excludes `.env`, `.env.*` (except `!.env.example`), `.env.local`, `.env.*.local`, `*.pem`, `*.key`, and `*.secret`.
- Secret keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CLIENT_TOKEN_SECRET`) stay strictly in backend environment variables and are never shipped in frontend code or production JS bundles.

---

## 6. Deployment Guide (Phase 6.4: Render + Vercel + Supabase)

CropCare AI 2.1 requires **no persistent local filesystem storage**: conversations and messages persist in Supabase PostgreSQL, uploaded images are validated in memory and discarded after Gemini analysis, and anonymous ownership tokens are stateless HMAC-SHA256 tokens.

### Environment Variables Reference

#### Render Backend (Backend-Only Secrets & Runtime Config)
| Variable | Source / Category | Required | Notes |
|---|---|---|---|
| `APP_ENV` | Runtime config | Yes | Set to `production` (enables strict startup checks & disables `/docs`, `/redoc`, `/openapi.json`) |
| `AI_PROVIDER` | Runtime config | Yes | `gemini` (active provider) |
| `GEMINI_MODEL` | Runtime config | Yes | `gemini-3.5-flash-lite` |
| `GEMINI_API_KEY` | **Google AI Studio (Secret)** | Yes | Backend-only; obtain from Google AI Studio |
| `SUPABASE_URL` | **Supabase Dashboard → Project Settings → API** | Yes | Base HTTPS project URL (`https://<project-ref>.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | **Supabase Dashboard → Project Settings → API (Secret)** | Yes | Backend-only secret key; **never** place in Vercel |
| `CLIENT_TOKEN_SECRET` | **Generated Server Secret** | Yes | ≥ 32 chars; generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"` |
| `CORS_ORIGINS` | Frontend Origin URL(s) | Yes | Explicit `https://` Vercel URL(s), e.g. `https://your-app.vercel.app` (no `*` wildcard) |
| `FRONTEND_URL` | Frontend Origin URL | Optional | Optional HTTPS custom domain automatically added to allowed CORS origins |
| `TRUST_PROXY_HEADERS` | Reverse-proxy security | Yes (Render) | `true` behind Render's proxy when `TRUSTED_PROXY_IPS` is restricted |
| `TRUSTED_PROXY_IPS` | Reverse-proxy security | Yes (Render) | Configured in `render.yaml` (`127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,100.64.0.0/10`) |

#### Vercel Frontend (Public Client Config Only)
| Variable | Source / Category | Required | Notes |
|---|---|---|---|
| `VITE_API_BASE_URL` | **Public Frontend Config** | Yes | Full HTTPS URL of your deployed Render backend (e.g. `https://cropcare-ai-backend.onrender.com`; no trailing slash) |

> **Security Warning:** Do **not** add `GEMINI_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or `CLIENT_TOKEN_SECRET` to Vercel environment variables.

### Recommended Deployment Order
1. **Confirm Supabase Schema:** Ensure [001_conversations_and_messages.sql](file:///c:/Users/itisd/pest/backend/supabase/migrations/001_conversations_and_messages.sql) (including `service_role` table grants) has been executed on your Supabase project.
2. **Deploy Backend First (Render):**
   - Connect the repository on Render using [render.yaml](file:///c:/Users/itisd/pest/render.yaml) (`rootDir: backend`, `buildCommand: pip install --upgrade pip && pip install -r requirements.txt`, single-worker Uvicorn `--workers 1 --proxy-headers`, health check `/api/health`).
   - Enter the `sync: false` secrets (`GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CLIENT_TOKEN_SECRET`, and an initial `CORS_ORIGINS` / `FRONTEND_URL`).
   - Verify `https://<your-render-service>.onrender.com/api/health` returns `200 OK` with `supabase.client_initialized: true`.
3. **Deploy Frontend Second (Vercel):**
   - Import the repository in Vercel with **Root Directory** set to `frontend` (uses [frontend/vercel.json](file:///c:/Users/itisd/pest/frontend/vercel.json) for Vite build + SPA fallback rewrites).
   - Set `VITE_API_BASE_URL` to your deployed Render HTTPS URL (`https://<your-render-service>.onrender.com`) and deploy.
4. **Finalize Backend CORS:**
   - Copy your deployed Vercel HTTPS URL (e.g. `https://cropcare-ai.vercel.app`) into `CORS_ORIGINS` (and `FRONTEND_URL` if using a custom domain) in Render Dashboard, then trigger a Render redeploy/restart if needed so live browser requests pass CORS cleanly.

---

## 7. User Accounts & Account-Scoped Data (CropCare AI 3.0 — Phase 2)

CropCare AI 3.0 adds optional Supabase Auth email/password accounts while preserving anonymous guest access and existing guest conversations.

### Public Frontend Environment Variables
Configure these in `frontend/.env` locally and in Vercel Project Settings (alongside `VITE_API_BASE_URL`):
- `VITE_SUPABASE_URL` — Supabase project URL (`https://<project-ref>.supabase.co`)
- `VITE_SUPABASE_ANON_KEY` — Public Supabase anon/publishable key only (never add `SUPABASE_SERVICE_ROLE_KEY` to frontend or Vercel)

### Supabase SQL Migration (`002_user_accounts_and_profiles.sql`)
After reviewing migration safety and existing data backups, execute [002_user_accounts_and_profiles.sql](file:///c:/Users/itisd/pest/backend/supabase/migrations/002_user_accounts_and_profiles.sql) in **Supabase Dashboard → SQL Editor**:
- Creates `public.profiles` linked to `auth.users(id)` (`ON DELETE CASCADE`) with RLS policies for authenticated users and `service_role` grants.
- Adds nullable `user_id` (`UUID REFERENCES auth.users(id) ON DELETE CASCADE`) to `public.conversations`, makes `client_id` nullable for authenticated-only chats, enforces `chk_conversations_owner`, and preserves all existing anonymous `client_id` conversations untouched.
- Includes documented additive rollback notes inside the migration comments if you need to revert before deleting account rows.

### Supabase Auth Redirect URLs
In **Supabase Dashboard → Authentication → URL Configuration**, add your local and deployed redirect URLs so email verification and password reset links return cleanly to the app:
- `http://localhost:5173/login`
- `http://localhost:5173/reset-password`
- `https://<your-vercel-domain>/login`
- `https://<your-vercel-domain>/reset-password`

### Guest-to-Account Conversation Migration
When a guest signs in or creates an account, the frontend calls `POST /api/auth/claim-anonymous` with both the verified Supabase `Authorization: Bearer <access_token>` and the signed guest `X-Guest-Token`. Only unclaimed conversations (`user_id IS NULL`) matching that `client_id` are migrated to `user_id`, preventing duplicate claims and cross-account access.
