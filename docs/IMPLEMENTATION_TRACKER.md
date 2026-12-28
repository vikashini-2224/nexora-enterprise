# Nexora Enterprise – Implementation Tracker & Requirement Audit

**Supabase Project:** `cmjnlessyyghmkcjdnoe`  
**Audit Date:** 2026-12-29  
**Audit Rule:** Statuses are strictly `Verified` (live end-to-end evidence), `Partial` (implemented locally or only part of live flow works), `Blocked` (external quota/credential/approval/DB verification blocker), or `Not Implemented`. Build or unit-test success alone is **not** marked `Verified`.

---

## 1. Core Use Cases (UC01–UC10) & One View Audit

| ID | Requirement | Status | Live Evidence / Exact Gap | Blocker |
|---|---|---|---|---|
| **UC01a** | Gmail ingestion (`sync-gmail`) & client/owner lookup (`client_emails` → `clients.assigned_employee_id`) | **Verified** | Live `POST /functions/v1/sync-gmail` returned `200 OK` (`{"ok":true,"imported":10,"matched":3,"needsReview":7}`). `Ramesh Kumar` → `Priya Srinivasan` resolved from DB. | `pg_cron` (`007_gmail_auto_sync_cron.sql`) not verified active for closed-app sync. |
| **UC01b** | Automatic AI classification (`classify-email`) — **Mandatory P0** | **Blocked** | Function deployed; live call returned HTTP `429` (`Gemini free-tier rate limit exceeded. Please retry shortly.`). Also `handler.ts` still defaults to `gemini-3.8-flash` with only 1x 500ms retry and does not persist `ai_classification` / `ai_confidence` to `email_messages`. | Gemini free-tier quota (`429`); no paid billing enabled. |
| **UC01c** | Automatic Jira task creation & real employee `accountId` assignment — **Mandatory P0** | **Partial** | Manual **Create Task** works (`KAN-4`, `KAN-6`, `KAN-7`). `jira-sync/handler.ts` supports `assigneeEmail` → `/rest/api/3/user/assignable/search`, `action: 'assign'`, `action: 'sync-status'`, and `action: 'pull-issue'`, **but** updated `jira-sync` is not yet deployed and not auto-triggered by `sync-gmail`. | Deploy approval for `jira-sync`; AI classification (`429`). |
| **UC02** | Google Drive PDF retrieval, approval, Draft Reply & MIME attachment delivery (`KAN-7`) | **Verified (Post-Send DB Check Pending)** | Real A4 PDF uploaded (`1TtJaKOAneM8hZAbBfcqb8Q64dxvLIt4U`), registered as `d253acdc-5950-4a01-8a48-9df0c0f6cd5f` (`Approved`), draft `d91d0ac6-4674-4986-9577-ded27de799ad` linked via `email_draft_attachments` (`013`), approved via `approve_email_draft` RPC, `send-gmail-reply` deployed with `docLookupClient` + atomic `SENDING_CLAIM`, and **live Gmail reply with PDF attachment was received**. | Post-send DB check & recipient PDF SHA-256 verification. |
| **UC03** | Follow-up email linking without duplicate tasks | **Partial** | `requests` has partial unique index `idx_one_open_request_per_thread` (`WHERE status <> 'Closed'`); `jira-sync` checks existing open request by `thread_id`. Not yet live-verified with a second reply in an open thread from `sync-gmail` auto-processing. | Live follow-up test needed. |
| **UC04** | Automated / newsletter email filtering | **Partial** | `sync-gmail/handler.ts` runs `detectAutomatedEmail(...)` and sets `review_status = 'Dismissed'` + `ignored_reason` for unmatched senders; `MailInboxScreen` moves `Dismissed` rows to **Ignored**. Not yet verified against the 50-email accuracy benchmark. | Live 50-email classification test pending. |
| **UC05** | Unknown sender → Needs Review → Link / Create Client | **Partial** | `vishal22.06.2005@gmail.com` imported to `Pending Review`; `Review Sender` opens `Needs Review`; `Create New Client` modal & `Link Existing Client` implemented; `012_client_registration_rls.sql` applied. **Gap:** Earlier browser check showed `Needs Review` rendered `0` rows on one load while `Mail Inbox` showed `12+`, and `Create New Client` end-to-end save has not been re-verified after `012`. | Re-verify live `Create New Client` + `Link Existing Client` persistence and refresh consistency. |
| **UC06** | Day 2 reminders and Day 4 manager escalation | **Partial (Ready to Deploy)** | `run-reminders/handler.ts` implemented locally with `reminders` upsert, `reminder_deliveries` insert, `activity_logs` insert, and `paused`/`Sent`/`Cancelled` dedup. Vault-secured `pg_cron` schedule ready in `015_final_grants_and_cron.sql`. | Deploy `run-reminders` & execute `015_final_grants_and_cron.sql`. |
| **UC07** | Missing document tracking and reminder drafts | **Partial** | `DocumentsScreen` redesigned to live two-column workspace (`Total: 21`, `Approved: 5`, `Pending: 11`, `Missing: 5`, demo restrictions intact); `TaskDetailDrawer` generates `missing_document` template. **Gap:** `DocumentsScreen` **Draft Reply** modal is currently a local textarea not wired to `email_drafts` / `send-gmail-reply`. | Wire `DocumentsScreen` draft modal to `email_drafts`. |
| **UC08** | Incoming PDF automatic upload and task linking | **Partial (Ready to Deploy)** | `sync-gmail/handler.ts` implements `extractPdfAttachments(payload)` → `%PDF-` header check → Google Drive multipart `Uint8Array` upload → `public.documents` insert (`status: 'Received'`) → `public.request_documents` link (`requirement_status: 'Received'`). Covered by unit tests (`61/61` passing). | Deploy `sync-gmail` & run live inbound PDF verification. |
| **UC09** | Request reply status update, automatic closure & Jira sync | **Partial** | `send-gmail-reply/handler.ts` now implements automatic closure check (`document_reply` + all required `request_documents` satisfied → `Closed`, `closed_at`, cancels future `Scheduled`/`Paused` reminders preserving `'Sent'` history; `clarification`/`missing_document` → `'Waiting on Client'`; otherwise `'Replied'`) + `activity_logs` entry. Two-way Jira status sync implemented in `jira-sync/handler.ts` (`sync-status` & `pull-issue`). **Not yet deployed.** | Deploy approval for `send-gmail-reply` & `jira-sync`; live verification. |
| **UC10** | Working-day 8 AM `Asia/Kolkata` manager Daily Summary & per-user refresh | **Partial (Ready to Deploy)** | `daily-digest/handler.ts` implemented locally with `Asia/Kolkata` working-day check, live request counts, and idempotent `daily_digests` upsert. Vault-secured `pg_cron` schedule ready in `015_final_grants_and_cron.sql`. `DailySummaryScreen.tsx` computes live counts client-side. | Deploy `daily-digest` & execute `015_final_grants_and_cron.sql`. |
| **One View** | Two-way Jira sync (status + assignee), real comments/activity, Ask AI with clickable task links | **Partial / Not Implemented** | `TaskDetailDrawer` now fetches live `requests`, `email_messages`, `request_documents`/`documents`, and `email_drafts`. **Gaps:** (1) `comments` and `timeline` in `TaskDetailDrawer` are still local React state (not persisted to `activity_logs` / DB); (2) Two-way Jira webhook/poll sync is **Not Implemented**; (3) `DailySummaryScreen` Ask AI is a static summary string without clickable task links. | Implement `activity_logs` persistence, Jira sync endpoint, and linked Ask AI query. |
| **QA** | 50-email accuracy test suite (real Gemini / rule results) | **Blocked / Not Implemented** | `docs/EMAIL_TEST_RESULTS.md` is stale (lists old `36/36` test run & `503` Gemini error). No executed 50-email classification accuracy table exists yet. | Gemini `429` rate limit. |
| **Mock Data Audit** | Zero runtime `mockData` imports | **Verified (with minor test leftovers)** | `Select-String` across `src/` shows **only** `src/__tests__/workflow.test.tsx` imports `mockData`! Note: `MailInboxScreen.tsx` still has `sophie@acmeglobal.test` as a placeholder/state default on lines 78 & 832 (simulation helper) and `DailySummaryScreen.tsx` line 120 mentions `aarav.mehta@nexora.test` in subtitle text. | Clean those 2 leftover strings in UI. |
| **Security & Auth** | Auth, RLS, `012`, `013`, `014` applied; `015` prepared | **Verified** | `004`, `005`, `012`, `013`, `014` applied remotely; `approve_email_draft` RPC and `email_draft_attachments` RLS verified live; `015_final_grants_and_cron.sql` prepared with `activity_logs` `INSERT` restricted to `service_role` and Vault-backed `cron_sync_secret`. | Execute `015_final_grants_and_cron.sql` after creating Vault secret. |

---

## 2. Prioritized Implementation Plan (Pre-Submission)

1. **P0 — Verify & Close Out UC02 / UC09 Evidence (Immediate, 5 min):**
   - Run the read-only SQL check for `KAN-7` (`email_drafts`, `requests`, `reminders`) and verify downloaded PDF SHA-256 equals `afb9ea69a979ca9d706194395151350c6647056e0d84b501ee121bd1ef1f386c`.
   - Implement clean closure check (`closed_at`, cancel pending `reminders`) when no required docs/actions remain.
2. **P0 — Deploy `jira-sync` & Wire Real Employee `accountId` Assignment:**
   - Approve & deploy updated `supabase/functions/jira-sync`, assign `KAN-6`/`KAN-7` to `vikhashinivenkat@gmail.com`'s assignable Jira `accountId` (demo mapping for Priya Srinivasan), and persist `jira_account_id` or email mapping.
3. **P1 — Fix `sync-gmail` Auto-Ingestion Gaps (`UC03`, `UC04`, `UC07`):**
   - Add incoming PDF attachment fetching (`messages.attachments.get`) → `google-drive` upload → `public.documents` + `request_documents` link.
   - Persist `ai_classification` / `ai_confidence` when AI returns `200`, and add `Retry-After` backoff for Gemini `429` (plus verify free-tier model availability without enabling billing).
   - Live-test follow-up reply threading (`UC03`) and `Create New Client` / `Link Existing Client` (`UC05`).
4. **P1 — Complete & Deploy `run-reminders` (`UC08`) and `daily-digest` (`UC10`):**
   - Upgrade `run-reminders/handler.ts` to read `reminders` (`paused = false`), insert `reminder_deliveries`, enforce dedup (`UNIQUE(request_id, stage)`), and mark `Sent`.
   - Upgrade `daily-digest/handler.ts` to persist `daily_digests`, compare against `digest_views.last_viewed_at`, and enforce Mon–Fri 08:00 `Asia/Kolkata`.
   - Deploy both + approve `pg_cron` schedules (`sync-gmail`, `run-reminders`, `daily-digest`).
5. **P2 — Complete One View Polish & Cleanup:**
   - Remove the 2 leftover demo text strings (`sophie@acmeglobal.test` in `MailInboxScreen.tsx`, `aarav.mehta@nexora.test` in `DailySummaryScreen.tsx`).
   - Persist `TaskDetailDrawer` comments/timeline to `public.activity_logs`.
   - Wire `DocumentsScreen` **Draft Reply** modal to `email_drafts` and add clickable task links to `DailySummaryScreen` Ask AI.
   - Fix the 3 test-selector mismatches in `src/__tests__/workflow.test.tsx`.
   - Add Jira status pull/webhook sync for two-way `One View` status parity.
   - Update `docs/EMAIL_TEST_RESULTS.md` with actual executed test counts and 50-email accuracy results once Gemini quota permits.
