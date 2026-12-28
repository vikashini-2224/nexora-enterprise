# Nexora Enterprise – Architecture & Use Case Matrix

## 1. Architecture Summary
- **Frontend:** Single-page React + TypeScript application with 9 primary screens (`Dashboard`, `Mail Inbox`, `All Requests`, `Needs Review`, `Clients`, `Documents`, `Reminders`, `Daily Summary`, `Settings`).
- **Database & Security:** Supabase PostgreSQL with Row-Level Security (`001`–`009` migrations). Authoritative employee identity uses `employees.auth_user_id = auth.uid()` with two roles: `Manager` and `Employee`.
- **Email Lifecycle:** `sync-gmail` fetches from the authorized test mailbox (`GMAIL_TEST_SENDER`), extracts full `text/plain` / `text/html` bodies, deduplicates on `(thread_id, provider_message_id)`, and matches `client_emails` → `clients.assigned_employee_id`.

## 2. Use Case Completion Matrix (`UC01`–`UC13`)
| Use Case | Status | Notes |
|---|---|---|
| UC01: Email → Assigned Task | **Implemented (Jira Blocked)** | Live Gmail + client/owner mapping verified; `jira-sync` awaits `JIRA_*` secrets |
| UC02: Find Document & Draft Reply | **Partial (Drive Blocked)** | Draft approval UI ready; Drive API awaits `GOOGLE_DRIVE_*` secrets |
| UC03: Follow-up Without Duplicate Task | **Implemented** | Thread deduplication via `(provider, mailbox_id, provider_thread_id)` |
| UC04: Automated Emails Ignored | **Implemented** | Header + content detection sets `Dismissed` + `ignored_reason` |
| UC05: Needs Review | **Implemented & Verified** | Unknown/low-confidence senders route to `Needs Review` |
| UC06: Day 2 / Day 4 Reminders | **Implemented Locally** | Tested in `workflow.test.tsx`; scheduler awaits `pg_cron` approval |
| UC07: Missing Documents | **Implemented Locally** | Tracked per client with human-approved reminder drafts |
| UC08: Attachments & Folders | **UI Ready (Drive Blocked)** | Awaits `GOOGLE_DRIVE_*` credentials |
| UC09: Reply & Request Completion | **Partial** | `send-gmail-reply` awaits deployment approval |
| UC10: Daily Summary | **Implemented Locally** | Per-user refresh & 4 KPI categories |
| UC11–UC13: Stretch Goals | **Hidden** | Prioritized UC01–UC10 |
