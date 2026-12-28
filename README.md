# Auralis AI

[Route inventory, data boundaries, testing and release guide](docs/operations.md) · [Launch preparation](docs/launch.md)

**An intelligent AI-powered student companion uniting a Three-Panel Study Studio, multi-model AI routing, deep-work focus tools, and calm wellness reflection in one unified workspace.**

[![Frontend: React + Vite](https://img.shields.io/badge/Frontend-React%2018%20%2B%20Vite-0ea5e9?style=flat-square)](#technology-stack)
[![Backend: Node.js + Express + TypeScript](https://img.shields.io/badge/Backend-Express%20%2B%20TypeScript-2563eb?style=flat-square)](#technology-stack)
[![Database: MySQL / TiDB Cloud](https://img.shields.io/badge/Database-Sequelize%20%2B%20MySQL%20%2F%20TiDB-0f172a?style=flat-square)](#deployment-architecture)
[![AI: NVIDIA NIM + Local Ollama](https://img.shields.io/badge/AI-NVIDIA%20NIM%20%2B%20Ollama-22d3ee?style=flat-square)](#ai-provider-architecture--model-routing)

---

## Introduction

Auralis AI (`nanda2463/auralis-ai`) is a full-stack cognitive workspace built for students and deep-work learners. Instead of splitting academic study tools, AI chat, focus timers, and emotional reflection across disconnected apps, Auralis brings them together behind authenticated user accounts with per-user encrypted AI provider credentials (BYOK) and optional local-model support.

> **Status Note:** Auralis AI is under active development. Users supply their own AI provider credentials (such as an NVIDIA NIM API key) or run a compatible local runtime (Ollama / LM Studio). Models are not bundled inside the repository.

---

## Key Features

| Area | Implemented Capabilities |
| :--- | :--- |
| **Three-Panel Study Studio** | Upload PDF, DOCX, PPTX, and text study materials (`pdf-parse`, `mammoth`, `officeparser`), run document-grounded Q&A, solve academic doubts (`/study`), and manage study plans (`/planner`). |
| **Multi-Model AI & BYOK Routing** | Configure **NVIDIA NIM** cloud endpoints with user-owned API keys encrypted at rest (`AES-256-GCM`), test live connectivity, discover available models, and route tasks independently via `/ai-models`. |
| **Local AI Support** | Connect **Ollama** (`http://127.0.0.1:11434`) or **LM Studio** (`http://127.0.0.1:1234`) for local development, or via Browser-Direct / secure tunnel setups. |
| **Focus Mode & Living Environments** | Deep-work timers (`/focus`), ambient soundscapes and environment customization (`/environments`), sleep wind-down mode (`/sleep`), and achievement milestones (`/achievements`). |
| **Mood & Wellness Reflection** | Private reflective journaling (`/journal`), voice mood tracking (`/voice`), mood check-ins (`/mood`), and analytics (`/analytics`, `/mood-analytics`). |
| **Temporal Computer Vision** | Client-side facial landmark and temporal ring-buffer analysis using `@mediapipe/tasks-vision`, `@vladmandic/face-api`, and `frontend/src/vision/` (`mediaPipeTracker.js`, `temporalRingBuffer.js`), with optional Python CV engine utilities in `backend/cv_engine/`. |
| **3D Intelligence Core** | Interactive WebGL/Three.js AI core (`NeuralManifold3D.jsx`) with state-synchronized lighting and reduced-motion accessibility support. |
| **Authentication & Security** | JWT authentication, email OTP verification & password reset (Gmail API, SMTP, or Resend), `bcryptjs` password hashing, `helmet`, rate limiting, and strict SSRF URL validation. |

---

## Screenshots

> Screenshots are not yet checked into the repository. Add verified captures under `docs/screenshots/` when available:
> - **Dashboard & 3D AI Core** — *Placeholder: add desktop/mobile dashboard capture*
> - **Three-Panel Study Studio** — *Placeholder: add document Q&A & study workspace capture*
> - **AI Model Manager** — *Placeholder: add NVIDIA NIM & Local AI configuration capture*

---

## Architecture Overview

```mermaid
flowchart LR
    User["Student Browser (React 18 + Vite)"]
    Worker["Cloudflare Workers (Static Assets SPA)"]
    API["Render Web Service (Express + TypeScript ESM)"]
    DB[("TiDB Cloud / MySQL (Sequelize 6)")]
    NVIDIA["NVIDIA NIM Cloud API (integrate.api.nvidia.com/v1)"]
    LocalAI["Local AI (Ollama / LM Studio)"]
    Email["Email OTP (Gmail API / SMTP / Resend)"]

    User -->|"HTTPS Static Assets"| Worker
    User -->|"HTTPS + JWT (/api/*)"| API
    User -.->|"Browser-Direct (Local Dev / CORS)"| LocalAI
    API -->|"TLS / Port 4000"| DB
    API -->|"Decrypted User BYOK Key"| NVIDIA
    API -.->|"Local Dev Only"| LocalAI
    API -->|"OTP Verification"| Email
```

---

## Technology Stack

### Frontend (`frontend/`)
- **Core:** React 18, Vite 5, React Router DOM 6, Axios
- **Styling & Animation:** Tailwind CSS 3, Framer Motion, Lucide React
- **3D & Charts:** Three.js (`NeuralManifold3D`), Recharts
- **Client-Side Vision:** `@mediapipe/tasks-vision`, `@vladmandic/face-api`

### Backend (`backend/`)
- **Runtime & Framework:** Node.js, Express 4, TypeScript ESM (`tsx` in dev, `tsc` for production)
- **Database & ORM:** Sequelize 6, `mysql2` (MySQL 8 / TiDB Cloud Serverless)
- **Security:** `helmet`, `express-rate-limit`, `jsonwebtoken`, `bcryptjs`, `cors`, AES-256-GCM credential encryption, SSRF IP/DNS validation
- **Document Extraction:** `multer`, `pdf-parse`, `mammoth`, `officeparser`
- **Email Delivery:** `googleapis` (Gmail API over HTTPS), `nodemailer` (SMTP), `resend`

---

## AI Provider Architecture & Model Routing

Auralis AI separates **Cloud AI** from **Local AI** and routes all AI features (`chat`, `study`, `study-chat`, `study-plans`, `reflections`, `mood`) through `backend/services/aiProviderService.js`:

1. **NVIDIA NIM (Cloud BYOK):**
   - Users add their own NVIDIA API key in **AI Model Manager** (`/ai-models`).
   - Keys are encrypted with `AES-256-GCM` using `AI_CREDENTIAL_SECRET` on the backend. Model discovery uses `/v1/models`, and a successful chat completion verifies the selected model.
   - Each user supplies a provider API key in AI Model Manager. The backend encrypts it, validates the selected model with a chat completion, and uses the saved key for that user’s requests.
2. **Local AI (Ollama / LM Studio):**
   - Preserved separately for local development (`http://127.0.0.1:11434` / `http://127.0.0.1:1234`).
   - Deployed cloud backends (e.g. Render) never route to `localhost` or private LAN IPs; Browser-Direct mode or a public HTTPS tunnel is required for remote access.
3. **No Silent Fallback:**
   - Requests use the user's configured provider and selected model and return the actual provider/model metadata without silently substituting an unconfigured provider.

---

## Project Folder Structure

```text
auralis/
├── backend/
│   ├── cv_engine/             # Python temporal CV analyzer (temporal_analyzer.py)
│   ├── middleware/            # Auth protection, rate limiters, CORS & sanitization
│   ├── models/                # Sequelize/compat model wrappers
│   ├── routes/                # Express API route modules (/api/*)
│   ├── services/              # AI routing, NVIDIA/Ollama adapters, email, study & mood services
│   │   └── providers/         # Provider adapters (adapters.js)
│   ├── sql/                   # SQL scripts
│   ├── src/
│   │   ├── config/            # Env loading & Sequelize/TiDB SSL connection
│   │   ├── db/                # Schema definitions, compat layer, db:migrate & db:verify
│   │   └── server.ts          # Express app entrypoint & route mounting
│   ├── tests/                 # Node test runner suites (node --import tsx --test)
│   ├── .env.example           # Backend environment template
│   ├── package.json
│   └── tsconfig.json
├── frontend/
│   ├── public/                # Static assets (favicon.svg, _redirects, environments, models, mediapipe)
│   ├── src/
│   │   ├── components/        # Reusable UI, AuralisLogo, three/NeuralManifold3D.jsx
│   │   ├── context/           # Auth, Theme, Emotion, Environment, Neural contexts
│   │   ├── environments/      # Living environment presets
│   │   ├── pages/             # App views (Landing, Login, Signup, Dashboard, StudyMode, AIModelManager, etc.)
│   │   ├── utils/             # API helpers (aiChatApi.js)
│   │   ├── vision/            # MediaPipe tracker & temporal ring buffer
│   │   ├── App.jsx            # Lazy-loaded routes
│   │   └── main.jsx           # Axios baseURL (VITE_API_URL) & app mount
│   ├── .env.example           # Frontend environment template
│   ├── package.json
│   └── vite.config.js         # Vite dev proxy & manualChunks config
├── desktop/                   # Desktop wrapper assets
├── netlify.toml               # Legacy Netlify build & SPA redirect config
├── render.yaml                # Render backend service blueprint
├── wrangler.jsonc             # Cloudflare Workers Static Assets deployment config
└── package.json               # Root workspace helper scripts
```

---

## Prerequisites

- **Node.js** `20.x` (matches `netlify.toml` and `render.yaml` deployment targets) and **npm**
- **MySQL 8** (local via XAMPP/MySQL) or **TiDB Cloud Starter** (port `4000` with TLS)
- **Optional:** An **NVIDIA NIM** API key (`nvapi-...`) for cloud inference, or **Ollama** / **LM Studio** for local inference

---

## Installation & Local Development Setup

### 1. Clone the repository and install dependencies

```bash
git clone https://github.com/nanda2463/auralis-ai.git
cd auralis-ai

npm install --prefix backend
npm install --prefix frontend
```

### 2. Configure environment variables

Copy the example environment files without committing `.env`:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

For local frontend development against the local backend (`http://localhost:5000`), Vite's dev proxy in `frontend/vite.config.js` forwards `/api` and `/uploads` automatically when `VITE_API_URL` is unset or pointed to `http://localhost:5000`.

### 3. Initialize the database schema

Build the backend TypeScript files and run the idempotent Sequelize migration and verification scripts:

```bash
cd backend
npm run build
npm run db:migrate
npm run db:verify
```

### 4. Start development servers

From the repository root (verified against root `package.json`, `backend/package.json`, and `frontend/package.json`):

```bash
# Terminal 1 — Backend API (tsx watch on http://localhost:5000)
npm run dev:backend

# Terminal 2 — Frontend Vite dev server (http://localhost:3000)
npm run dev:frontend
```

On Windows, `START.bat` is also available in the root directory.

---

## Environment Variable Configuration

All variables below are documented from `backend/.env.example` and `frontend/.env.example`. Replace all placeholders with your own secrets.

### Backend (`backend/.env`)

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `NODE_ENV` | Runtime mode (`development` or `production`) | `development` |
| `PORT` | Express HTTP port | `5000` |
| `CORS_ORIGIN` | Comma-separated allowed frontend origins (required in production; `*` rejected in prod) | `http://localhost:3000,http://127.0.0.1:3000` |
| `JWT_SECRET` | Secret for signing auth JWTs (32+ chars) | `replace_with_64_char_random_secret` |
| `AI_CREDENTIAL_SECRET` | Dedicated AES-256-GCM encryption key for user BYOK API keys (do not reuse `JWT_SECRET`) | `replace_with_64_char_random_secret` |
| `OTP_SECRET` | HMAC secret for email OTP hashing | `replace_with_64_char_random_secret` |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | MySQL / TiDB connection parameters (`4000` for TiDB Cloud, `3306` local) | `127.0.0.1` / `3306` / `auralis_ai` |
| `DB_SSL`, `DB_SSL_CA`, `DB_SSL_REJECT_UNAUTHORIZED` | TLS settings (`DB_SSL=true` required for TiDB Cloud) | `false` (local), `true` (TiDB Cloud) |
| `DB_AUTO_SYNC`, `DB_SYNC_ALTER` | Keep `false` in production; use `npm run db:migrate` | `false` |
| `AURALIS_CLOUD_DAILY_LIMIT` | Default daily cloud usage allowance displayed for each user | `100` |
| `OLLAMA_BASE_URL`, `OLLAMA_MODEL` | Default local Ollama endpoint & model | `http://127.0.0.1:11434` / `nemotron-mini:4b` |
| `EMAIL_PROVIDER` | OTP delivery provider: `gmail-api`, `gmail` (SMTP), or `resend` | `gmail-api` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | OAuth2 credentials when `EMAIL_PROVIDER=gmail-api` | *(user-supplied)* |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | SMTP settings when using Nodemailer | `smtp.gmail.com` / `587` |
| `RESEND_API_KEY`, `RESEND_FROM` | Resend API settings when `EMAIL_PROVIDER=resend` | *(user-supplied)* |

### Frontend (`frontend/.env`)

| Variable | Description | Example |
| :--- | :--- | :--- |
| `VITE_API_URL` | Backend base URL without `/api`. Only the exact production Workers origin defaults to `https://auralisai.onrender.com` when unset | `https://your-backend-service.onrender.com` |

---

## Verified Startup & Build Commands

| Scope | Command | Purpose |
| :--- | :--- | :--- |
| Root | `npm run dev:backend` | Run backend with `tsx watch src/server.ts` |
| Root | `npm run dev:frontend` | Run Vite dev server in `frontend/` |
| Root | `npm run build:backend` | Compile backend TypeScript (`tsc` -> `backend/dist`) |
| Root | `npm run build:frontend` | Build frontend production bundle (`vite build` -> `frontend/dist`) |
| Backend | `npm run db:migrate` | Run Sequelize schema migrations (`node dist/src/db/migrate.js`) |
| Backend | `npm run db:verify` | Verify database connectivity and schema (`node dist/src/db/verify.js`) |
| Backend | `npm start` | Start compiled backend (`node dist/src/server.js`) |
| Frontend | `npm run preview` | Preview built `frontend/dist` locally |

---

## API Overview

Mounted in `backend/src/server.ts`:

| Base Path | Module | Purpose |
| :--- | :--- | :--- |
| `/api/health` | `server.ts` | API & database connectivity health check |
| `/api/auth` | `routes/auth.js` | Registration, email OTP verification, login, password reset, `/me` |
| `/api/user` | `routes/user.js` | User profile and preferences |
| `/api/ai-providers` | `routes/aiProviders.js` | BYOK NVIDIA NIM & local provider CRUD, live probe, model list, default/routing |
| `/api/ai` | `routes/ai.js` | Unified AI chat, workspace readiness, local model catalog |
| `/api/chat` | `routes/chat.js` | Conversational assistant |
| `/api/study` | `routes/study.js` | Study sessions, document processing, quizzes/flashcards, doubt solving |
| `/api/study-chat` | `routes/studyChat.js` | Document-aware study chat |
| `/api/study-plans` | `routes/studyPlans.js` | Study planner endpoints |
| `/api/focus` | `routes/focus.js` | Focus timer & deep-work session tracking |
| `/api/sessions` | `routes/sessions.js` | Activity session records |
| `/api/mood` | `routes/mood.js` | Mood entries and mood analytics |
| `/api/reflections` | `routes/reflections.js` | Journal entries & AI wellness reflections |
| `/api/voice` | `routes/voice.js` | Voice mood features |
| `/api/sleep` | `routes/sleep.js` | Sleep mode & wind-down tracking |
| `/api/environments` | `routes/environments.js` | Living environment presets & sound recommendations |
| `/api/achievements` | `routes/achievements.js` | Streaks, XP, and achievement milestones |
| `/api/analytics` | `routes/analytics.js` | Productivity & cognitive analytics |
| `/api/diagnostics` | `routes/diagnostics.js` | Secret-protected read-only DB schema diagnostics |

---

## Deployment Architecture

### 1. Frontend — Cloudflare Workers (Static Assets)
Configured in `wrangler.jsonc`:
- **Worker Name:** `auralis-ai`
- **Build Command:** `cd frontend && npm run build` (with `VITE_API_URL` set in Cloudflare build environment variables)
- **Pre-deploy Hook:** `wrangler.jsonc` runs `node -e "require('fs').rmSync('frontend/dist/_redirects', { force: true })"` so Cloudflare Workers Static Assets uses `"not_found_handling": "single-page-application"` cleanly while preserving `frontend/public/_redirects` for Netlify compatibility.

### 2. Backend — Render
The existing `auralisai` service tracks `main` and runs from `backend/`. Its build command is `npm install --include=dev && npm run build`, and its start command is `npm start`. The Free service has no pre-deploy command. Use `/api/health` for the HTTP release check and follow the [database migration runbook](backend/PRODUCTION_DB_MIGRATION.md) before merging the BYOK release.

Production requires `NODE_ENV=production`, an explicit `CORS_ORIGIN` allowlist, `JWT_SECRET`, `AI_CREDENTIAL_SECRET`, and the database connection. Keep the existing email provider credentials for signup and password recovery. `OTP_SECRET` is optional because OTP already uses `JWT_SECRET` when it is unset.

### 3. Database — TiDB Cloud Starter
- MySQL-compatible serverless SQL over **port `4000`** with **`DB_SSL=true`**. The backend verifies the TLS certificate in production.
- Keep `DB_AUTO_SYNC=false` and `DB_SYNC_ALTER=false`; apply schema changes via `npm run db:migrate`.
- For the BYOK release, run `npm run db:migrate --prefix backend -- --byok-only` from the repository root after building the backend and before merging into the auto-deployed production branch. Existing configurations retain their keys and establish readiness by testing the provider or completing an inference.

---

## Security & Privacy Considerations

- **Encrypted BYOK Storage:** User API keys are encrypted at rest using `AES-256-GCM` with `AI_CREDENTIAL_SECRET` and are never stored in `localStorage` or returned in plaintext responses.
- **SSRF Protection:** Custom provider URLs undergo hostname/IP validation (`resolveAndValidateEndpoint`) to block loopback, link-local, cloud metadata (`169.254.169.254`), and private LAN destinations in production.
- **Transport & App Hardening:** `helmet` headers, explicit `CORS_ORIGIN` allowlists in production, request body size limits, input sanitization, and tiered rate limiters (`apiLimiter`, `aiLimiter`, `authLimiter`).
- **Privacy Controls:** Private documents and wellness journals are governed by explicit user consent (`allowCloudForPrivateDocs`) before cloud inference.

---

## Current Development Status

- Core authentication (registration, email OTP, login, password reset), TiDB Cloud schema migrations, NVIDIA NIM BYOK routing, Study Studio document extraction, Focus Mode, Mood/Journal views, and Cloudflare Workers + Render deployment configs are implemented in the repository.
- Automated backend unit/integration tests in `backend/tests/` use mocked HTTP/database layers for CI safety; live production verification depends on your own deployed environment variables, database, and user-supplied NVIDIA NIM API keys.

---

## Roadmap

- [ ] Automated end-to-end test suite in `frontend/` and CI GitHub Actions workflow
- [ ] Streaming SSE token delivery across all Study Studio and General Chat views
- [ ] Expanded desktop packaging polish under `desktop/`
- [ ] Additional verified screenshots and walkthrough documentation

---

## Troubleshooting

| Symptom | Likely Cause & Fix |
| :--- | :--- |
| `Invalid _redirects configuration` on Cloudflare Workers | Ensure `wrangler.jsonc`'s `build.command` removes `frontend/dist/_redirects` before Wrangler reads `frontend/dist`. |
| `Authentication service URL is not configured` in production | Set `VITE_API_URL` (no trailing slash or `/api`) in your frontend build environment and rebuild. |
| CORS errors from deployed frontend | Add the exact frontend origin (`https://<worker>.workers.dev` or custom domain) to `CORS_ORIGIN` on Render with no trailing slash. |
| `SMTP` timeout (`ETIMEDOUT`) on Render Free | Use `EMAIL_PROVIDER=gmail-api` (HTTPS OAuth2) or `EMAIL_PROVIDER=resend` instead of port `587`. |
| `Connections using insecure transport are prohibited` (TiDB) | Set `DB_PORT=4000`, `DB_SSL=true`, and `DB_SSL_REJECT_UNAUTHORIZED=true`. |
| Local Ollama unreachable from Render | Deployed backends cannot reach `127.0.0.1` on your laptop; use NVIDIA NIM in the cloud or Browser-Direct mode with `OLLAMA_ORIGINS=*` locally. |

---

## Contributing

1. Fork the repository and create a feature branch from `main`.
2. Keep `.env` files, API keys, and OAuth tokens out of commits.
3. Run `npm run build:backend` and `npm run build:frontend` (plus relevant tests under `backend/tests/`) before opening a pull request.
4. Open a pull request describing the change, affected routes/components, and verification results.

---

## Acknowledgements

- [NVIDIA NIM](https://build.nvidia.com/) for Nemotron cloud inference APIs
- [Ollama](https://ollama.com/) & [LM Studio](https://lmstudio.ai/) for local model execution
- [Three.js](https://threejs.org/), [MediaPipe](https://developers.google.com/mediapipe), [TiDB Cloud](https://www.pingcap.com/tidb-cloud/), [Render](https://render.com/), and [Cloudflare Workers](https://workers.cloudflare.com/)

---

## License

Backend package metadata (`backend/package.json`) specifies the **ISC** license. No standalone `LICENSE` file is currently present at the repository root.
