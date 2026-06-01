# MindMirror AI

A real-time focus and cognitive load assistant for students and developers. Track focus sessions, review productivity patterns, and build better study habits with a lightweight AI-inspired dashboard.

## Features

- Authentication with email/password signup and login
- Real-time focus session tracking
- Analytics dashboard with charts and session history
- Gamification with XP, streaks, and profile stats
- React frontend with a dark, animated interface
- Node.js/Express backend with MongoDB persistence

## Tech Stack

Frontend:

- React 18 with Vite
- Tailwind CSS
- Framer Motion
- Recharts
- React Router

Backend:

- Node.js and Express
- MongoDB with Mongoose
- JWT authentication
- bcrypt password hashing

## Prerequisites

- Node.js v18 or higher
- npm
- MongoDB local server or MongoDB Atlas

For MongoDB Atlas setup, see `MONGODB_SETUP.md`.

## Backend Setup

```powershell
cd backend
npm install
copy env.example .env
```

Edit `backend/.env`:

```env
PORT=5000
MONGODB_URI=mongodb://127.0.0.1:27017/mindmirror
JWT_SECRET=replace_this_with_a_long_random_secret
NODE_ENV=development
```

For Atlas, replace `MONGODB_URI` with your Atlas URI:

```env
MONGODB_URI=mongodb+srv://<username>:<encoded-password>@cluster0.example.mongodb.net/mindmirror?retryWrites=true&w=majority
```

Start the backend:

```powershell
npm run dev
```

Expected output:

```text
Connected to MongoDB
Server running on port 5000
API: http://localhost:5000/api
```

## Frontend Setup

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend runs on `http://localhost:3000`.

## Usage

1. Open `http://localhost:3000`.
2. Create an account.
3. Start a focus session from the dashboard.
4. Interact with your computer while the session runs.
5. Review session history and analytics.

## API Endpoints

Authentication:

- `POST /api/auth/signup`
- `POST /api/auth/login`

Sessions:

- `POST /api/sessions/start`
- `PUT /api/sessions/:sessionId/update`
- `PUT /api/sessions/:sessionId/end`
- `GET /api/sessions`
- `GET /api/sessions/analytics`

User:

- `GET /api/user/profile`
- `PUT /api/user/profile`

Health:

- `GET /api/health`

## Project Notes

- This is a demo/hackathon project.
- Focus states are inferred from interaction patterns.
- No webcam or medical data is collected.
- Data is stored in the MongoDB database configured by `MONGODB_URI`.
- Do not commit `backend/.env`.

## Helpful Docs

- `SETUP.md`: quick full-project setup
- `MONGODB_SETUP.md`: detailed MongoDB setup
- `connect-mongodb.md`: quick Atlas connection-string guide
- `TROUBLESHOOTING.md`: common fixes
- `PROJECT_STRUCTURE.md`: codebase map
