# Auralis AI — Production MySQL Migration & Render Deployment Runbook

## BYOK release on the existing Render service

The production API on `auralisai.onrender.com` checks the BYOK column after connecting when `NODE_ENV=production`, `RENDER_EXTERNAL_HOSTNAME=auralisai.onrender.com` and `RENDER_GIT_BRANCH=main`. This uses the same guarded operation as `--byok-only`. It adds only a missing nullable column and refuses to rewrite an existing incompatible column. If it fails, inspect the Render deployment logs and database DDL permissions before retrying. A connected health endpoint alone does not verify the schema or identify the live commit.

From the repository root, with the approved production database connection exported securely in the shell:

```sh
npm run build:backend
npm run db:migrate --prefix backend -- --byok-only
```

This mode checks the existing `ai_providers` table, adds the nullable `verifiedModelId` column when missing, and verifies its type. It does not run schema sync or change any existing records. The existing backend can run with the new column present. Leave the column in place during an application rollback.

Run the command from an authorized machine that can reach the database before merging into the Render service's tracked branch. The Free service cannot run a pre-deploy command. Keep the current `AI_CREDENTIAL_SECRET` and `JWT_SECRET` in place. Existing providers can establish readiness by running a connection test or completing an inference after deployment.

## 1. Phase 1 & 2 Audit Summary (Local Environment)
- **Database Engine & ORM:** MySQL (`mysql2` + `sequelize` 6.37.8) using InnoDB tables, UTF-8mb4, unsigned integers, JSON columns, ENUMs, and cascading foreign keys referencing `users.id` and `ai_providers.id`.
- **Important Local Discovery:** Because `server.ts` imported `connection.ts` before `dotenv.config()` executed at runtime, local XAMPP data (25 InnoDB tables including `users`, `mood_entries`, `ai_providers`, `ai_models`, `study_chat_messages`, etc.) was stored inside the `mindmirror` schema while `auralis_ai` remained empty (`0` tables).
- **Verified Safe Local Backups (outside Git repo):**
  - `C:\Users\nandh\mindmirror-backups\auralis_mindmirror_backup_*.sql` (complete multi-DB backup)
  - `C:\Users\nandh\mindmirror-backups\mindmirror_active_data_*.sql` (portable single-DB backup ready to import into `auralis_ai` or an external cloud MySQL schema)

## 2. Production Safety Guarantees Implemented
- `backend/src/db/index.ts` **never** runs `sequelize.sync({ alter: true })` or `sync({ force: true })` when `NODE_ENV=production`.
- `backend/src/db/connection.ts` supports `DATABASE_URL` / `MYSQL_URL`, discrete `DB_*` variables, TLS/SSL (`DB_SSL=true`, `DB_SSL_CA`, `DB_SSL_REJECT_UNAUTHORIZED`), `utf8mb4`, and configurable connection pooling (`DB_POOL_MAX`, `DB_POOL_MIN`, `DB_POOL_ACQUIRE`, `DB_POOL_IDLE`).
- Safe, idempotent migration CLI:
  - `npm run build`
  - `npm run db:migrate` (runs `CREATE TABLE IF NOT EXISTS` + additive column checks only — never drops tables or creates duplicate indexes)
  - `npm run db:verify` (verifies connectivity, SSL state, and all 25 expected InnoDB tables)

## 3. Manual Steps When Ready to Deploy to External Cloud MySQL & Render
1. **Sync Local Data into `auralis_ai` (Optional Local Consolidation — requires your confirmation):**
   - If you want local XAMPP `auralis_ai` to hold your existing `mindmirror` data:
     ```powershell
     Get-Content "C:\Users\nandh\mindmirror-backups\mindmirror_active_data_<timestamp>.sql" | & "C:\xampp\mysql\bin\mysql.exe" -u root auralis_ai
     ```
2. **Provision External Managed MySQL** (e.g., Aiven for MySQL Free Tier, TiDB Cloud, AWS RDS, DigitalOcean Managed MySQL, or Railway MySQL) and create database `auralis_ai`.
3. **Initialize Schema on External Cloud MySQL:**
   - Point temporary env vars (or run in Render Shell after deploy):
     ```bash
     npm run build
     npm run db:migrate
     npm run db:verify
     ```
   - Or import `mindmirror_active_data_<timestamp>.sql` if you wish to migrate your existing local records:
     ```bash
     mysql -h <CLOUD_HOST> -P <PORT> -u <USER> -p --ssl-mode=REQUIRED auralis_ai < mindmirror_active_data_<timestamp>.sql
     ```
4. **Configure Render Service Environment Variables:**
   - `NODE_ENV=production`
   - `DB_HOST`, `DB_PORT`, `DB_NAME=auralis_ai`, `DB_USER`, `DB_PASSWORD` (or `DATABASE_URL`)
   - `DB_SSL=true`, `DB_SSL_REJECT_UNAUTHORIZED=true` (and `DB_SSL_CA` if your provider uses a custom CA PEM)
   - `DB_AUTO_SYNC=false`, `DB_SYNC_ALTER=false`
   - `JWT_SECRET`, `AI_CREDENTIAL_SECRET`, `CORS_ORIGIN=https://<your-frontend-domain>`
   - Users enter NVIDIA or compatible provider credentials in AI Model Manager. Keep `AI_CREDENTIAL_SECRET` stable so existing encrypted keys remain readable.
