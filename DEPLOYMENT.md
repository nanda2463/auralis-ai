# Auralis AI – Production Deployment & Local AI Guide

## Architecture Overview
- **Frontend**: React + Vite + Tailwind CSS + MediaPipe Face Landmarker (Netlify)
- **Backend**: Node.js + Express + TypeScript + Sequelize + Python OpenCV Temporal Engine (Render / Docker)
- **Database**: Production MySQL 8.x (Aiven / Railway / AWS RDS)

---

## 1. Backend Deployment (Render)
1. Connect your repository to Render using `render.yaml` (or Docker via `backend/Dockerfile` if Python OpenCV temporal analysis is needed in cloud).
2. Configure environment variables from `backend/.env.example`:
   - `NODE_ENV=production`
   - `CORS_ORIGIN=https://your-site.netlify.app`
   - `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_SSL=true`
   - `JWT_SECRET`, `AI_CREDENTIAL_SECRET`
   - `RESEND_API_KEY` or `SMTP_*` for Email OTP verification.
3. Health Check endpoint: `GET /api/health`.

## 2. Frontend Deployment (Netlify)
1. Netlify automatically reads `netlify.toml` (`base = "frontend"`, `publish = "dist"`).
2. Set `VITE_API_URL=https://your-auralis-backend.onrender.com` in Netlify Site Environment Variables.

## 3. Connecting Local AI (Ollama / LM Studio) from a Remote Cloud Deployment
- When Auralis AI is deployed on Render + Netlify, `http://127.0.0.1` on the **backend server** refers to the Render container, **not** your laptop.
- **Option A (Browser-Direct Mode)**: In **AI Model Manager (`/ai-models`)**, choose `Browser-Direct` mode and enable CORS on your local AI server:
  - **Ollama**: `OLLAMA_ORIGINS=https://your-site.netlify.app ollama serve`
  - **LM Studio**: Enable **CORS** in Developer -> Local Server Settings.
- **Option B (Cloud OpenAI-Compatible Endpoint)**: Register an HTTPS endpoint (e.g., OpenAI, NVIDIA NIM, Groq, Together) in **AI Model Manager**. Keys are encrypted with AES-256-GCM on the backend and never exposed to the browser.

## 4. Docker Compose (Self-Hosted Full Stack)
```bash
docker compose up --build -d
```
