# MindMirror AI

A full-stack, real-time focus, cognitive load, and academic productivity assistant. Track focus sessions, chat with your on-device AI focus coach, solve academic doubts, summarize study resources, and build deep work habits with complete data privacy.

---

## 🌟 Key Capabilities

* **On-Device Local LLM:** Powered natively by **Ollama** (e.g. `qwen2.5:1.5b`, `nemotron`, or any local model). Runs 100% private and offline on your computer with zero API costs, with optional Google Gemini cloud fallback.
* **Focus & Cognitive Load Tracking:** Real-time focus sessions, interaction tracking, and adaptive binaural sound recommendations.
* **Academic Study Copilot:** Academic doubt solver, automated flashcard generation, multi-choice quiz generator, and document summarization (PDF, DOCX, TXT, PPT).
* **AI Reflection & Wellness Coach:** Empathetic cognitive load reflections and mood tracking.
* **Hardened Security & Authentication:**
  * JWT session tokens with active database verification (`/api/auth/me`).
  * `bcryptjs` password hashing and strong password enforcement (min 8 chars, letters + numbers, common password blacklist).
  * Rate limiting to prevent brute-force attacks (`authLimiter`, `apiLimiter`, and `aiLimiter`).
  * `helmet` HTTP security headers, CORS origin protection, input sanitization, and hidden Express fingerprinting.
* **Gamification:** Focus streaks, levels, XP rewards, and milestone badges.

---

## 🛠 Tech Stack

### Frontend
* **Framework:** React 18 with Vite
* **Styling & UI:** Tailwind CSS, Framer Motion
* **Visualizations:** Recharts
* **Routing:** React Router DOM
* **State & Auth:** React Context with Axios interceptors & session validation

### Backend
* **Runtime & Framework:** Node.js, TypeScript & Express
* **Database & ORM:** MySQL with Sequelize
* **Security & Auth:** Helmet, Express Rate Limit, JWT, bcryptjs
* **Local LLM Engine:** Ollama REST API (`http://127.0.0.1:11434`)
* **Cloud Fallback:** Google Generative AI (Gemini 2.0 Flash)

---

## 🚀 Quick Start

### 1. Prerequisites
* **Node.js** v18 or higher & `npm`
* **MySQL** (e.g., via XAMPP, WAMP, or standalone MySQL on port 3306)
* **Ollama** (optional, recommended for local LLM inference): [ollama.com](https://ollama.com)
  ```powershell
  ollama pull qwen2.5:1.5b
  ```

### 2. One-Click Start (Windows)
Double-click `START.bat` or run:
```powershell
.\START.bat
```
This automatically verifies MySQL, checks Ollama, and starts both backend (`http://localhost:5000`) and frontend (`http://localhost:3000`).

### 3. Manual Start

#### Backend:
```powershell
cd backend
npm install
npm run build
npm run dev
```

#### Frontend:
```powershell
cd frontend
npm install
npm run dev
```

---

## 🔐 Environment Configuration (`backend/.env`)

```env
PORT=5000
NODE_ENV=development

# MySQL Database
DB_HOST=localhost
DB_PORT=3306
DB_NAME=auralis_ai
DB_USER=root
DB_PASSWORD=

# Authentication & Security
JWT_SECRET=your_long_random_jwt_secret
JWT_EXPIRES_IN=7d
CORS_ORIGIN=http://localhost:3000,http://localhost:5173,http://127.0.0.1:3000
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX=500

# Local LLM (Ollama)
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:1.5b

# Optional Cloud AI Fallback (Google Gemini)
GEMINI_API_KEY=your_gemini_key
GEMINI_MODEL=gemini-2.0-flash
```

---

## 📡 Core API Endpoints

### Authentication & User
* `POST /api/auth/register` - Create account with strong password validation
* `POST /api/auth/login` - Authenticate and receive JWT
* `GET /api/auth/me` - Validate session and get current user data
* `POST /api/auth/logout` - Invalidate client session
* `GET /api/user/profile` - User profile and stats

### Local LLM & AI
* `GET /api/ai/status` - Status of local Ollama connection and active model
* `GET /api/ai/models` - List installed Ollama models
* `POST /api/ai/chat` - Generic local LLM chat endpoint
* `POST /api/chat/message` - MindMirror focus & cognitive wellness coach
* `POST /api/study-chat/message` - Academic tutor chat

### Study & Productivity
* `POST /api/study/doubt` - Solve academic questions with step-by-step reasoning
* `POST /api/study/notes` - Generate structured notes & summaries
* `POST /api/study/quiz/generate` - Generate quizzes
* `POST /api/study/resources/upload` - Upload PDF/DOCX/PPT study files

### Focus & Analytics
* `POST /api/sessions/start` - Start tracking a focus session
* `POST /api/sessions/end` - Complete focus session, calculate XP & stats
* `GET /api/analytics` - Productivity analytics and history
