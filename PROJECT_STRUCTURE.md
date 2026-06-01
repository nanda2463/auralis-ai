# Project Structure

```text
mindmirror-ai/
|-- backend/
|   |-- models/
|   |   |-- User.js
|   |   `-- FocusSession.js
|   |-- routes/
|   |   |-- auth.js
|   |   |-- sessions.js
|   |   `-- user.js
|   |-- middleware/
|   |   `-- auth.js
|   |-- env.example
|   |-- package.json
|   `-- server.js
|-- frontend/
|   |-- src/
|   |   |-- components/
|   |   |   |-- Navbar.jsx
|   |   |   `-- ProtectedRoute.jsx
|   |   |-- context/
|   |   |   `-- AuthContext.jsx
|   |   |-- pages/
|   |   |   |-- Analytics.jsx
|   |   |   |-- Dashboard.jsx
|   |   |   |-- Landing.jsx
|   |   |   |-- Login.jsx
|   |   |   |-- Profile.jsx
|   |   |   `-- Signup.jsx
|   |   |-- App.jsx
|   |   |-- index.css
|   |   `-- main.jsx
|   |-- index.html
|   |-- package.json
|   |-- vite.config.js
|   |-- tailwind.config.js
|   `-- postcss.config.js
|-- connect-mongodb.md
|-- MONGODB_CLUSTER_RECOMMENDATION.md
|-- MONGODB_SETUP.md
|-- README.md
|-- SETUP.md
|-- START.bat
|-- TROUBLESHOOTING.md
|-- update-cluster-address.ps1
|-- update-mongodb-env.ps1
`-- .gitignore
```

## Backend

`backend/server.js`

- Loads environment variables.
- Connects to MongoDB through Mongoose.
- Mounts API routes.
- Exposes `/api/health`.
- Starts the Express server after MongoDB connects.

`backend/models/User.js`

- Stores user profile and progress fields.
- Hashes passwords before save.
- Provides password comparison for login.

`backend/models/FocusSession.js`

- Stores focus sessions, state history, duration, interactions, and XP earned.
- Indexes sessions by user and creation time.

`backend/routes/auth.js`

- Handles signup and login.
- Issues JWTs.

`backend/routes/sessions.js`

- Starts, updates, ends, and lists focus sessions.
- Builds analytics data.

`backend/routes/user.js`

- Reads and updates user profile data.

`backend/middleware/auth.js`

- Verifies JWTs and protects authenticated routes.

## Frontend

`frontend/src/context/AuthContext.jsx`

- Stores authentication state.
- Provides login, signup, and logout actions.
- Manages the auth token.

`frontend/src/pages/Dashboard.jsx`

- Starts and ends focus sessions.
- Tracks interactions.
- Shows live focus state and user stats.

`frontend/src/pages/Analytics.jsx`

- Displays focus charts and session history.

`frontend/src/pages/Profile.jsx`

- Displays user profile and progress stats.

`frontend/src/components/ProtectedRoute.jsx`

- Blocks private pages when the user is not logged in.

## Data Flow

Authentication:

```text
User -> Signup/Login -> Backend validates -> JWT returned -> Frontend stores token -> Private routes unlock
```

Focus session:

```text
Dashboard -> Start session -> Backend creates record -> Frontend sends updates -> End session -> XP and stats update
```

Analytics:

```text
Analytics page -> Fetch sessions -> Process chart data -> Render with Recharts
```

## MongoDB Files

- `MONGODB_SETUP.md`: full setup guide
- `connect-mongodb.md`: quick connection-string guide
- `MONGODB_CLUSTER_RECOMMENDATION.md`: cluster tier guidance
- `update-mongodb-env.ps1`: writes a full MongoDB URI to `backend/.env`
- `update-cluster-address.ps1`: builds an Atlas URI from cluster details and writes it to `backend/.env`
