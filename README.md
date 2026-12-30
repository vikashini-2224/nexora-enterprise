> **Portfolio context:** Hands-on React and Supabase project. This repository includes application code, database migrations, integration documentation and test fixtures. The workflows below describe the project's scope; deployment and integration behavior depend on environment configuration.

# Nexora Enterprise

Enterprise accounting firm workflow platform: **Incoming Email → Client Identification → AI Classification → Employee Assignment → Task & Document Management → Draft Reply & Human Approval → Reminders → Daily Summary**.

## Tech Stack
- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Lucide Icons
- **Backend / Database:** Supabase (PostgreSQL, Auth, RLS, Edge Functions)
- **Integrations:** Gmail API (`sync-gmail` with UC08 inbound PDF auto-upload), Google Gemini (`classify-email`, free tier), Jira (`jira-sync` with conflict-aware two-way sync), Google Drive (`google-drive` binary PDF upload/preview/download)
- **Testing:** Vitest (`npx vitest run`), TypeScript (`npx tsc --noEmit`)

## Environment Setup
1. Copy `.env.example` to `.env.local` and set:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
2. Configure Supabase Edge Function secrets (server-side only):
   - `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `GMAIL_SYNC_MODE=business`
   - `GEMINI_API_KEY`, `AI_PROVIDER=gemini`
   - `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT_KEY`
   - `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET`, `GOOGLE_DRIVE_REFRESH_TOKEN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`
3. Create `cron_sync_secret` in **Supabase Dashboard → Vault** before applying `supabase/migrations/015_final_grants_and_cron.sql`.

## Commands
```bash
npm install
npm run dev          # Local dev server
npx tsc --noEmit     # TypeScript check
npx vitest run       # Unit & integration tests (61/61)
npm run build        # Production build (dist/)
```

## 10-Minute Demo Flow
1. **Login:** Sign in as `priya.srinivasan@nexora.test` (Employee) or `vikhashinijuju@gmail.com` (Karthik Raman, Manager).
2. **Mail Inbox:** Live Gmail messages appear newest-first; `vikhashinivenkat@gmail.com` maps to **Ramesh Kumar** (owner: **Priya Srinivasan**); unknown senders go to **Needs Review**.
3. **All Requests (One View):** View/filter requests, inspect email thread, documents, reminders, and activity history.
4. **Clients & Employees:** 10 South Indian clients (`CL001`–`CL010`) mapped across 4 employees + 1 manager.
5. **Reminders & Daily Summary:** Day 2 owner reminder, Day 4 manager escalation, Pause/Resume, and per-user Daily Summary refresh.
