[![Auralis AI — Study your notes. Find your focus.](docs/auralis.svg)](https://auralis-ai.cb6824.workers.dev/)

<div align="center">

**[Open Auralis](https://auralis-ai.cb6824.workers.dev/)　·　[Create an account](https://auralis-ai.cb6824.workers.dev/signup)　·　[Sign in](https://auralis-ai.cb6824.workers.dev/login)**

[Try a study session](#try-a-study-session)　·　[Choose your AI](#choose-your-ai)　·　[Explore](#explore)　·　[Run locally](#run-locally)　·　[Security and quality](#security-and-quality)　·　[Under the hood](#under-the-hood)

</div>

# Auralis AI

Bring a chapter, a question, or a deadline. Auralis helps you turn notes into practice questions, set aside time to answer them, and decide what to review tomorrow.

## Try a study session

**Pick a starting point.** The cards below expand right here on GitHub. Workspace links open the live app and require sign-in.

<details open>
<summary><strong>I have a chapter to revise and 25 minutes.</strong></summary>

1. **Minutes 0–5** · Open [Study Studio](https://auralis-ai.cb6824.workers.dev/study). Upload your notes and select the file. Ask for three questions about the section you find hardest.
2. **Minutes 5–20** · Start a 15-minute custom timer in [Focus Mode](https://auralis-ai.cb6824.workers.dev/focus). Close your notes and write an answer to each question from memory.
3. **Minutes 20–25** · Check your answers against the original chapter. Add the question you missed to [Study Planner](https://auralis-ai.cb6824.workers.dev/planner) for tomorrow.

**Copy into Ask Notes**

```text
Ask me three questions about the central idea in my selected notes.
Start with recall, then ask me to apply the idea, then test a common
misconception. Leave out the answers until I have tried.
```

</details>

<details>
<summary><strong>I’m stuck on a concept. I don’t have a file.</strong></summary>

Open [AI Assistant](https://auralis-ai.cb6824.workers.dev/chat) or click the companion orb in your workspace. Replace “recursion” with your topic and try this prompt.

```text
Explain recursion using one small example. Show me where it stops.
Then change one line and ask me to predict what happens. Wait for my answer.
```

For a source check, enable search in the free tutor and use a short public topic. Open the cited page yourself before relying on a date, rule, or exam requirement.

</details>

<details>
<summary><strong>I’m distracted and want a gentler start.</strong></summary>

Open [Inner Space](https://auralis-ai.cb6824.workers.dev/journal) and use **Auralis Awareness → Check in manually**. Pick how you feel, then save only if you want a history entry. The camera is optional.

Choose an [environment](https://auralis-ai.cb6824.workers.dev/environments), open [Focus Mode](https://auralis-ai.cb6824.workers.dev/focus), and give yourself one small goal. Try reading a single page and writing its main idea in your own words.

</details>

### Test yourself before you open the app

You reread a definition until it looks familiar. Which next step best tests whether you can recall it?

<details>
<summary>A · Highlight the most important phrase</summary>

Highlighting shows what you noticed while the answer was visible. Cover the phrase and see whether you can reconstruct it.

</details>
<details>
<summary>B · Close the book and explain it in your own words</summary>

**That’s the recall test.** Now reopen the book and look for one detail you missed. Turn that detail into tomorrow’s question.

</details>
<details>
<summary>C · Read the definition one more time</summary>

Rereading can clarify a confusing sentence. To test recall, put the book away first and try to explain the idea without looking.

</details>

## Choose your AI

Choose a mode in [AI Assistant](https://auralis-ai.cb6824.workers.dev/chat). **Ask Auralis**, the orb across the workspace, reads that choice when you open it. Dedicated tools such as document analysis have their own processing paths.

| Mode | Best for | What to expect |
| --- | --- | --- |
| **Free cloud tutor** | Getting started without an API key | Llama 3.3 runs through Cloudflare Workers AI. Shared and per-user limits apply. |
| **On this device** | Keeping chat inference in your browser | Choose Qwen3 or SmolLM2. The first download is about 650 MB or 385 MB respectively. Browser storage and available memory matter. |
| **My provider** | Using your preferred model | Add your own key in [AI Model Manager](https://auralis-ai.cb6824.workers.dev/ai-models), verify it, and choose a model. Provider charges may apply. |

<details>
<summary><strong>Where does my question go?</strong></summary>

```mermaid
flowchart LR
  A["Chat or orb"] --> B{"Selected mode"}
  B -->|Device| C["Browser worker"]
  B -->|Free tutor| D["Cloudflare Worker"]
  D -->|Check session| E["Render API"]
  D -->|Check allowance| F["Daily budget"]
  D -->|Generate| G["Workers AI"]
  D -->|Optional public query| H["Wikipedia"]
  B -->|My provider| E
  E -->|Account credentials| I["Selected provider"]
```

- The orb clears its visible conversation when closed. Main chat history is separated by account and mode in browser storage.
- Cloud search can send the public query to Wikipedia. Source review compares the response with available excerpts and can still miss errors.
- Device mode applies to chat inference. Uploading a file to Study Studio still sends it to the backend.
- Never paste an API key into a prompt. Enter it in AI Model Manager.

</details>

## Explore

| I want to… | Open |
| --- | --- |
| See my day | [Dashboard](https://auralis-ai.cb6824.workers.dev/dashboard) · [Study Planner](https://auralis-ai.cb6824.workers.dev/planner) |
| Learn something | [Study Studio](https://auralis-ai.cb6824.workers.dev/study) · [AI Assistant](https://auralis-ai.cb6824.workers.dev/chat) |
| Start a session | [Focus Mode](https://auralis-ai.cb6824.workers.dev/focus) · [Environments](https://auralis-ai.cb6824.workers.dev/environments) |
| Reflect or wind down | [Inner Space](https://auralis-ai.cb6824.workers.dev/journal) · [Auralis Awareness](https://auralis-ai.cb6824.workers.dev/mood) · [Sleep](https://auralis-ai.cb6824.workers.dev/sleep) |
| Check progress | [Analytics](https://auralis-ai.cb6824.workers.dev/analytics) · [Achievements](https://auralis-ai.cb6824.workers.dev/achievements) · [Wellness insights](https://auralis-ai.cb6824.workers.dev/mood-analytics) |
| Personalize the workspace | [Profile](https://auralis-ai.cb6824.workers.dev/profile) · [AI Model Manager](https://auralis-ai.cb6824.workers.dev/ai-models) |

<details>
<summary><strong>Preview the six themes</strong></summary>

The companion orb changes color with the palette. Open the theme picker in the app to switch.

![Six paired page and accent color swatches](docs/themes.svg)

| Theme | Page | Accent |
| --- | --- | --- |
| Warm Ivory + Charcoal | `#F5F1E8` | `#30343B` |
| Sage + Cream | `#F1F3E8` | `#355B49` |
| Lavender + Slate | `#F3F0FA` | `#514777` |
| Rose + Sand | `#F8EFE8` | `#803F51` |
| Midnight Blue | `#0C182C` | `#A5CDFF` |
| Obsidian Dark | `#070b1b` | `#6853D1` |

</details>

## Run locally

Use Node.js 22.12+ or 24, npm, and a **disposable MySQL-compatible development database**. Use separate credentials for development.

<details>
<summary><strong>1 · Install the frontend and backend</strong></summary>

```bash
git clone https://github.com/nanda2463/auralis-ai.git
cd auralis-ai
npm ci --prefix backend
npm ci --prefix frontend
```

Copy [backend/.env.example](backend/.env.example) to `backend/.env` and [frontend/.env.example](frontend/.env.example) to `frontend/.env` if those local files do not already exist.

</details>

<details>
<summary><strong>2 · Configure private settings and initialize your local database</strong></summary>

Set your local database connection, independent random values for `JWT_SECRET`, `OTP_SECRET` and `AI_CREDENTIAL_SECRET`, and a development email provider for OTP. Keep secrets out of `VITE_*` variables. Confirm the database destination before running migrations.

#### Backend (`backend/.env`)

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

#### Frontend (`frontend/.env`)

| Variable | Description | Example |
| :--- | :--- | :--- |
| `VITE_API_URL` | Backend base URL without `/api`. Only the exact production Workers origin defaults to `https://auralisai.onrender.com` when unset | `https://your-backend-service.onrender.com` |

Run from the repository root.

```bash
npm run build:backend
npm run db:migrate --prefix backend
npm run db:verify --prefix backend
```

</details>

<details>
<summary><strong>3 · Start both servers and check the connection</strong></summary>

Run each command in its own terminal from the repository root.

```bash
npm run dev:backend
```

```bash
npm run dev:frontend
```

Open [localhost:3000](http://localhost:3000) and [the local health endpoint](http://localhost:5000/api/health). Check that the database field says `connected`.

The Vite development proxy connects to Express on port 5000. The free tutor and model-file routes depend on the [Cloudflare Worker](wrangler.jsonc) and its bindings. Running Vite alone does not reproduce those services.

</details>

<details>
<summary><strong>4 · Test and build</strong></summary>

```bash
node --test frontend/tests/*.test.js
cd backend
node --import tsx --test tests/*.test.ts
cd ..
npm run build:backend
npm run build:frontend
```

Review test configuration before running database integration tests. A skipped database test does not verify isolation. See the [browser smoke suite](frontend/tests/browser/smoke.mjs) for UI journeys.

</details>

## Security and quality

[![Auralis security monitor](https://github.com/nanda2463/auralis-ai/actions/workflows/security-monitor.yml/badge.svg?branch=main)](https://github.com/nanda2463/auralis-ai/actions/workflows/security-monitor.yml)

Click the badge to inspect recent runs. The [scheduled workflow](.github/workflows/security-monitor.yml) checks public endpoints and audits production dependencies. Its status covers those checks only.

<details>
<summary><strong>How does Auralis protect my data?</strong></summary>

| What you share | How Auralis handles it | Inspect |
| --- | --- | --- |
| Your provider key | The backend encrypts saved keys with AES-256-GCM. Provider routing uses the signed-in account’s configuration. | [Encryption](backend/utils/cryptoAndSsrf.js) · [Account isolation tests](backend/tests/byok.test.ts) |
| A custom provider URL | The backend checks destinations to block requests to private and local network addresses. | [URL checks](backend/tests/ssrf.test.ts) |
| A study document | Study Studio sends the file to the server. A separate parser process runs with a timeout and a JavaScript heap limit. | [Parser](backend/services/documentReader.js) · [Upload tests](backend/tests/fileExtract.test.ts) |
| A sign-in code | An email code is used during verification. Keep it out of chats, screenshots and support requests. | [OTP tests](backend/tests/auth.otp.test.ts) |

</details>

<details>
<summary><strong>Run the quality checks yourself</strong></summary>

After installing dependencies, run these checks from the repository root with development settings.

```bash
npm audit --prefix frontend --omit=dev
npm audit --prefix backend --omit=dev
node --test frontend/tests/*.test.js
cd backend
node --import tsx --test tests/httpPolicy.test.ts tests/byok.test.ts tests/ssrf.test.ts tests/auth.otp.test.ts tests/fileExtract.test.ts
```

The [two-account database test](backend/tests/byok.database.test.ts) is separate. It requires a disposable local database named `auralis_byok_test` on `127.0.0.1` and explicit opt-in with `AURALIS_TEST_DB=1`. Never point it at production.

Dependency audits check known advisories. They cannot establish that every application flow is secure.

</details>

<details>
<summary><strong>Report a security concern privately</strong></summary>

Check the [repository’s Security tab](https://github.com/nanda2463/auralis-ai/security) for private reporting options. If none are available, ask the maintainer for a private channel before sharing details. Leave out API keys, login codes, session tokens and personal documents.

</details>

## Under the hood

| Layer | Start reading here |
| --- | --- |
| React, Vite and browser workers | [Routes](frontend/src/App.jsx) · [Orb](frontend/src/components/Companion.jsx) · [Themes](frontend/src/utils/palettes.js) |
| Cloudflare Workers | [Request handler](model-files.mjs) · [Tutor and quotas](tutor.mjs) · [Bindings](wrangler.jsonc) |
| Express and TypeScript | [Server](backend/src/server.ts) · [Routes](backend/routes) · [Services](backend/services) |
| Sequelize and TiDB / MySQL | [Database setup](backend/src/db) · [Models](backend/models) |
| Operations | [Deployment blueprint](render.yaml) · [Operating guide](docs/operations.md) · [API health](https://auralisai.onrender.com/api/health) |

<details>
<summary><strong>Browse the API by feature</strong></summary>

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

The Worker handles `/api/tutor` separately from Express. See [the routing configuration](wrangler.jsonc).

</details>

<details>
<summary><strong>Troubleshoot a study session</strong></summary>

| Symptom | What to check |
| --- | --- |
| The orb is slow | Check its mode label. A device model needs time to load. For a short public question, try Free cloud tutor. |
| The tutor has reached its limit | Wait for the allowance to reset or choose another mode explicitly. |
| A file won’t index | The Study Studio upload ceiling is 50 MB. Text extraction has a separate two-million-character limit. Try a shorter, text-based chapter. |
| A provider fails verification | Check the provider endpoint, key permissions and exact model ID in AI Model Manager. Never share a key in a bug report. |
| A local session fails | Check the API health response, allowed frontend origin and email configuration. |

</details>

## Contributing

[Report a bug](https://github.com/nanda2463/auralis-ai/issues/new) with the route, browser, steps and expected behavior. Remove private notes, account details and credentials from screenshots. Keep security-sensitive reports out of public issues.

Developed by **[Chenchu Purna Nanda Sai Harsha Boga](https://github.com/nanda2463)**. Meta develops the Llama model used by the free cloud tutor.

## License

**Proprietary · All rights reserved.** © 2026 Chenchu Purna Nanda Sai Harsha Boga.

Please [contact the developer](https://github.com/nanda2463) for written permission before reusing, modifying, redistributing or deploying Auralis AI. See the [full license](LICENSE) for exceptions and third-party terms.

[↑ Back to Auralis AI](#auralis-ai)
