# Nexora Enterprise – Use Case Audit (`UC01`–`UC13`)

| Screen | Feature | Use Case | Status | Decision | Reason | Required Integration |
|---|---|---|---|---|---|---|
| **Dashboard** | KPI Cards (New, Overdue, Unassigned, Waiting on Client) + Actionable List | UC01–UC10 | Partial (mock counts in demo) | **Keep & Bind** | Core manager/staff overview | Supabase `requests` |
| **Mail Inbox** | Two-column inbox, filters, search, sort, full body, `Ramesh Kumar` / `Priya Srinivasan`, `Create Task`, `Draft Reply`, `Needs Review`, `Ignore` | UC01–UC05, UC08–UC09 | Live Gmail + Supabase | **Keep & Wire AI** | Core entry point; standalone Compose unnecessary | `sync-gmail`, `classify-email` |
| **All Requests** | Staff One View table, filters, Task Detail Drawer, status/owner updates | UC01–UC03, UC09 | UI complete; Jira blocked | **Keep** | Central request lifecycle | `jira-sync` (`JIRA_*` secrets) |
| **Needs Review** | Unknown sender, low confidence, client/employee selection, dismiss | UC04–UC05 | UI + local state | **Keep** | Human-in-the-loop gate | Supabase `email_messages` |
| **Clients** | 10 South Indian clients, `client_emails`, assigned staff, open/missing counts | UC01, UC07 | UI + `006`/`009` SQL | **Keep** | Client ownership & routing | Supabase `clients`, `client_emails` |
| **Documents** | Client/year folders, PDF upload, missing docs, draft reminder | UC02, UC07–UC08 | UI + mock Drive | **Keep** | Document collection & approval | Google Drive (`GOOGLE_DRIVE_*`) |
| **Reminders** | Day 2 owner reminder, Day 4 manager escalation, Pause/Resume, History | UC06–UC07 | UI + local rules | **Keep** | SLA escalation | `pg_cron` + `RESEND_API_KEY` |
| **Daily Summary** | 4 KPIs, What Changed vs Full Summary, 8 AM digest, Ask AI | UC10 | UI + local state | **Keep** | Manager daily digest | `classify-email` / `pg_cron` |
| **Settings** | 7 sections (General, Employees & Roles, Integrations, AI Config, Reminders, Digest, Safety) | Admin | UI complete; Gemini default | **Keep** | Manager-only configuration | Supabase |
| **Stretch (UC11–UC13)** | Calendar, Tax Q&A, Auto-send | UC11–UC13 | Disabled/Hidden | **Hide** | Prioritize UC01–UC10 | Calendar / Drive |
