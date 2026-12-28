# Auralis operating guide

Cloudflare Workers serves the Vite bundle and resolves client routes to index.html. React bootstraps the theme before rendering. AuthContext restores the browser session. Protected pages still require the API to check the authenticated owner on every request. The Render API mounts Express routers and uses Sequelize with MySQL-compatible storage. Email and model requests cross separate trust boundaries.

## Browser map

| Location | Component |
| --- | --- |
| / | Landing |
| /login | Login |
| /signup | Signup |
| /verify-otp | VerifyOtp |
| /forgot-password | ForgotPassword |
| /dashboard | Dashboard |
| /analytics | Analytics |
| /mood | MoodTracking |
| /mood-analytics | MoodAnalytics |
| /profile | Profile |
| /focus | FocusMode |
| /journal | Journal |
| /chat | Chat |
| /voice | VoiceMood |
| /achievements | Achievements |
| /sleep | SleepMode |
| /study | StudyMode |
| /ai-models | AIModelManager |
| /planner | StudyPlanner |
| /environments | EnvironmentStudio |
| * | Navigate |

## API map

Paths relative to the Render origin. Each router below lives in backend/routes. Send Bearer authentication for private requests. Use JSON except multipart uploads. Never include tokens in URLs. GET /api/health reports process and database state. The diagnostics schema check needs separate authorization.

| Prefix | Router | Method and suffix |
| --- | --- | --- |
| /api/auth | auth.js | `POST /verify-otp`, `POST /resend-otp`, `POST /forgot-password`, `POST /verify-reset-otp`, `POST /reset-password`, `GET /me`, `POST /logout`, `POST /register`, `POST /signup`, `POST /login` |
| /api/sessions | sessions.js | `POST /start`, `PUT /:sessionId/update`, `PUT /:sessionId/end`, `GET /`, `GET /analytics` |
| /api/user | user.js | `GET /profile`, `PUT /profile` |
| /api/focus | focus.js | `POST /start`, `PUT /complete`, `GET /history` |
| /api/analytics | analytics.js | `GET /mood-summary`, `POST /mood` |
| /api/reflections | reflections.js | `POST /`, `GET /` |
| /api/chat | chat.js | `POST /message`, `POST /end-session` |
| /api/voice | voice.js | `POST /analyze`, `GET /history` |
| /api/ai | ai.js | `GET /status`, `GET /models`, `POST /chat`, `POST /generate`, `GET /recommend-sound`, `POST /initialize`, `GET /readiness`, `POST /device-assessment`, `GET /device-profile`, `DELETE /device-profile`, `PUT /mode`, `GET /local/catalog`, `POST /local/install`, `POST /local/cancel`, `DELETE /local/installations/:id` |
| /api/achievements | achievements.js | `GET /` |
| /api/sleep | sleep.js | `POST /start`, `PUT /complete`, `GET /stats` |
| /api/study | study.js | `POST /doubt`, `POST /notes`, `POST /quiz/generate`, `POST /quiz/submit`, `POST /planner`, `POST /focus/start`, `PUT /focus/complete`, `GET /history` |
| /api/study-chat | studyChat.js | `POST /message`, `GET /history` |
| /api/mood | mood.js | `POST /detect`, `POST /detect-facial`, `PUT /:id/feedback`, `GET /trends`, `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id` |
| /api/ai-providers | aiProviders.js | `GET /`, `GET /configurations`, `POST /probe`, `POST /test`, `POST /`, `POST /configurations`, `PUT /:id(\\d+)`, `PUT /configurations/:id`, `POST /:id/test`, `PUT /:id/default`, `PUT /routing`, `PUT /default`, `GET /:provider/models`, `DELETE /:id`, `DELETE /configurations/:id` |
| /api/study-plans | studyPlans.js | `GET /`, `POST /`, `PUT /:id`, `DELETE /:id` |
| /api/environments | environments.js | `GET /preferences`, `PUT /preferences`, `POST /reset`, `POST /upload`, `POST /presets`, `DELETE /presets/:id`, `POST /recommend`, `POST /surprise` |
| /api/diagnostics | diagnostics.js | `GET /database-schema` |
| /api/study/resources | studyResources.js | `POST /upload`, `GET /`, `DELETE /:id`, `POST /ask`, `POST /notes`, `POST /quiz`, `POST /quiz/submit`, `POST /revision` |

## Data and trust boundaries

Sequelize declarations in backend/src/db/schema.ts cover these tables.

- users
- focus_sessions
- focus_mode_sessions
- mood_entries
- reflections
- achievements
- sleep_sessions
- voice_analyses
- study_sessions
- study_resources
- study_chat_messages
- ai_providers
- ai_models
- user_ai_settings
- study_plans
- journal_entries
- mood_insights
- facial_analysis_sessions
- user_environment_preferences
- environment_presets
- device_profiles
- local_runtime_installations
- model_installations
- ai_usage_records
- ai_connection_history
- auth_otps

* Treat the authenticated user ID as the tenant boundary. Scope provider, resource, chat and session reads and writes to that owner. Keep encrypted provider material out of response serializers. Treat retrieved documents and generated text as untrusted content.
* The API token, cached user and account-scoped history are browser data. On a shared computer sign out and clear site data. Account namespacing cannot stop other people who control the browser profile. Legacy unscoped chat data stays hidden because its ownership is unknown.
* Study resources use multipart field **file**. The parser runs in a child process with a 30 second deadline, limited JS heap and two active slots per API process. This does not cap native allocations or isolate filesystem access. Uploaded files on ephemeral disks can disappear after redeploy. Extracted text is persisted separately.
* Background images are public by URL. Never upload confidential images. Study documents and audio do not belong in the static file mount.

## First session

Register, verify the emailed code and sign in. Open AI Model Manager, add a provider, supply its key and model, and test inference before choosing the default. A model listing alone cannot prove inference access. Ask a short question, refresh and verify the selected model. Open Study Studio and choose a text-based PDF, DOCX, slide deck or TXT under 20 MB. Check the explanation against the original. Start a focus session and complete it before reviewing progress.

## Releasing and contributing

Use the README install and environment instructions. Work on main for this project, fetch before editing, inspect staged changes and keep secrets, test outputs and real user data out of Git. Run from repository root unless specified.

1. Run npm audit and npm audit --omit=dev separately inside frontend and backend. Run npm run build and npm run build:backend from root.
2. Run node --test frontend/tests/*.test.js and, inside backend, node --import tsx --test tests/*.test.ts. For the integration suite use an isolated disposable MySQL-compatible server with DB_HOST=127.0.0.1, DB_NAME=auralis_byok_test, its own DB_PORT, DB_USER and DB_PASSWORD, no URL overrides, and AURALIS_TEST_DB=1. Never point tests at shared data. Provider HTTP responses are simulated.
3. For browser tests install playwright-core@1.66.1 in a scratch directory with Chrome available. Copy frontend/tests/browser/smoke.mjs there. Start local Vite, set AURALIS_QA_URL to its loopback origin with port and run node smoke.mjs from scratch. API fixtures do not test real delivery, billing or network policy.
4. Check backups and existing schema before a production migration. Inspect ai_providers with SHOW COLUMNS FROM ai_providers LIKE 'verifiedModelId'. If missing, after backend build use npm run db:migrate --prefix backend -- --byok-only against the approved database. It expects a nullable VARCHAR(180). Stop on incompatible types. The general Render predeploy command runs a broader migration including legacy provider type changes. Review it separately.
5. Verify Render build, migration, start and database status in order. Keep existing encryption, JWT and OTP secrets. Ensure CORS_ORIGIN includes the exact Workers origin. Verify the deployed frontend bundle uses https://auralisai.onrender.com and test direct navigation to /login. Compare HTML asset names before clearing caches.
6. Use controlled test accounts for live delivery, reset, repeated login, provider verification, minimal chat, document upload and deletion. Check API status and sanitized errors. For 401 reauthenticate, for 422 check document contents, for 503 retry after processing settles. Inspect provider access and model ID on inference failure.
7. On regression restore prior known-good Workers and Render builds. Keep additive columns, user data and secrets. Revert the offending commit through normal history after testing. Never force push or run destructive sync.
