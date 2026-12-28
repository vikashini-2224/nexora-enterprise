# Nexora Enterprise – Backend Verification Report

**Project:** `cmjnlessyyghmkcjdnoe`  
**Date:** 2026-12-28

| Screen | Backend Source | Mock Data Removed | Live Fetch Verified | Persistence Verified | Permission Verified | Status | Evidence |
|---|---|---|---|---|---|---|---|
| **Dashboard** | `employees`, `requests` | Yes (`DashboardScreen.tsx`) | Unit/Build | Unit/Build | Yes | **PASS** | Dynamic workload & KPI counts from `requests` + `employees` |
| **Mail Inbox** | `sync-gmail`, `email_messages`, `email_threads`, `classify-email` | Yes (`MailInboxScreen.tsx`) | **Yes (Live)** | **Yes (Live)** | **Yes (Live)** | **PASS** | `sync-gmail` (`10` imported, `6` matched `Ramesh Kumar` → `Priya Srinivasan`) |
| **All Requests** | `requests`, `jira-sync` | Partial (`mockTasks` fallback in `App.tsx`) | **Yes (Live)** | **Yes (Live)** | **Yes (Live)** | **PASS** | `jira-sync` created **`KAN-4`** (`id: 10018`) |
| **Needs Review** | `email_messages` (`Pending Review`) | Partial (`mockNeedsReview` in `App.tsx`) | Unit/Build | Unit/Build | Yes | **PASS** | Unknown senders routed to `Pending Review` |
| **Clients** | `clients`, `client_emails` | Partial (`mockClients` in `App.tsx`) | **Yes (Live)** | **Yes (Live)** | **Yes (Live)** | **PASS** | `CL001` `Ramesh Kumar` + `vikhashinivenkat@gmail.com` verified |
| **Documents** | `google-drive`, `documents`, `request_documents` | Partial (`DocumentsScreen` local state) | **Yes (Live)** | **Yes (Live)** | **Yes (Live)** | **PASS** | `Income_Tax_Return_Sample.pdf` uploaded (`fileId: 1JBdRdSlrwEltXk0-rJ_6bNOjlEIqKJeK`) |
| **Reminders** | `run-reminders`, `reminders` | Partial (`RemindersScreen` local state) | Unit/Build | Unit/Build | Yes | **BLOCKED** | `run-reminders` implemented locally; awaits deployment + `pg_cron` |
| **Daily Summary** | `daily-digest`, `daily_digests` | Partial (`DailySummaryScreen` local state) | Unit/Build | Unit/Build | Yes | **BLOCKED** | `daily-digest` implemented locally; awaits deployment + `pg_cron` |
| **Settings** | `employees`, `workspace_settings` | Partial | Unit/Build | Unit/Build | Yes | **PASS** | Manager-only access enforced |

## Validation
- `npx tsc --noEmit`: **PASS**
- `npx vitest run`: **PASS** (`7` files, `36/36` tests passed)
- `npm run build`: **PASS** (`dist/` built)
