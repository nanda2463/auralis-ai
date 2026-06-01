# Troubleshooting Guide

## Site Not Opening

Check the backend:

```powershell
curl http://localhost:5000/api/health
```

Expected response:

```json
{"status":"OK","message":"MindMirror AI API is running"}
```

Check the frontend:

```text
http://localhost:3000
```

## Backend Will Not Start

### MongoDB connection error

The backend exits if MongoDB cannot connect.

Fix checklist:

- Confirm `backend/.env` exists.
- Confirm `MONGODB_URI` is set.
- For local MongoDB, make sure the MongoDB service is running.
- For Atlas, make sure the database user, password, cluster host, and IP access list are correct.
- Restart the backend after changing `.env`.

Local default:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/mindmirror
```

Atlas format:

```env
MONGODB_URI=mongodb+srv://<username>:<encoded-password>@cluster0.example.mongodb.net/mindmirror?retryWrites=true&w=majority
```

### Authentication failed

- Check the Atlas database username and password.
- URL-encode special password characters.
- Confirm the database user has read/write permissions.

Examples:

```text
@ becomes %40
# becomes %23
$ becomes %24
```

### IP address not allowed

In MongoDB Atlas:

1. Open **Network Access**.
2. Add your current IP address.
3. Restart the backend.

### Missing JWT secret

`backend/.env` needs:

```env
JWT_SECRET=replace_this_with_a_long_random_secret
```

Use a long random value for real deployments.

## Port Already in Use

Backend port 5000:

```powershell
netstat -ano | findstr :5000
```

Either stop that process or change `PORT` in `backend/.env`.

Frontend port 3000:

Change the frontend dev server port in `frontend/vite.config.js`, or stop the process already using the port.

## Dependencies Not Installing

Try this inside the affected folder:

```powershell
npm install
```

If installation is corrupted, remove `node_modules` and `package-lock.json`, then run `npm install` again.

## Frontend Blank Page

Check:

- Backend is running.
- Browser console has no API or React errors.
- `frontend/vite.config.js` proxies `/api` to `http://localhost:5000`.

Expected proxy shape:

```js
server: {
  proxy: {
    '/api': {
      target: 'http://localhost:5000',
    },
  },
}
```

## Start Servers

Use the starter script:

```powershell
.\START.bat
```

Or start manually:

Backend:

```powershell
cd backend
npm run dev
```

Frontend:

```powershell
cd frontend
npm run dev
```

## Final Checklist

- Backend prints `Connected to MongoDB`.
- Backend health check works.
- Frontend loads at `http://localhost:3000`.
- Signup works.
- Login works.
- Dashboard loads after login.
