# Quick Setup Guide

## Prerequisites

Install:

- Node.js v18 or higher
- npm
- MongoDB Community Edition or a MongoDB Atlas cluster

## 1. Open the Project

```powershell
cd "C:\Users\nandh\mindmirror ai"
```

## 2. Set Up MongoDB

Local MongoDB:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/mindmirror
```

MongoDB Atlas:

1. Create a free shared cluster.
2. Create a database user.
3. Add your current IP address in Network Access.
4. Copy the Node.js connection string.
5. Add `/mindmirror` before the `?`.
6. Put it in `backend/.env` as `MONGODB_URI`.

Detailed Atlas steps are in `MONGODB_SETUP.md`.

## 3. Backend Setup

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

Start the backend:

```powershell
npm run dev
```

The backend should print:

```text
Connected to MongoDB
Server running on port 5000
API: http://localhost:5000/api
```

## 4. Frontend Setup

Open a new terminal:

```powershell
cd frontend
npm install
npm run dev
```

The frontend should be available at `http://localhost:3000`.

## 5. Test the App

1. Open `http://localhost:3000`.
2. Sign up with an email and password.
3. Start a focus session from the dashboard.
4. End the session and check analytics.

## Helpful Commands

Update `MONGODB_URI` with a full URI:

```powershell
.\update-mongodb-env.ps1 -MongoDbUri "mongodb+srv://<username>:<encoded-password>@cluster0.example.mongodb.net/mindmirror?retryWrites=true&w=majority"
```

Build an Atlas URI from cluster details:

```powershell
.\update-cluster-address.ps1 -ClusterHost "cluster0.example.mongodb.net" -Username "<username>" -Password "<password>"
```

Health check:

```powershell
curl http://localhost:5000/api/health
```

## Production Build

Frontend:

```powershell
cd frontend
npm run build
```

Backend:

```powershell
cd backend
npm start
```

Set `NODE_ENV=production` and use strong production secrets before deploying.
