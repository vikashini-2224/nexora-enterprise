# Nexora Enterprise – Email Test & Live Verification Results

**Supabase Project:** `cmjnlessyyghmkcjdnoe`  
**Updated:** 2026-12-29

## 1. Live Integration Verification
| Integration | Endpoint | Live Result | Evidence |
|---|---|---|---|
| **Gmail Sync** | `sync-gmail` | **PASS** | `200 OK` (`{"ok":true,"imported":10,"matched":3,"needsReview":7}`); `vikhashinivenkat@gmail.com` → `Ramesh Kumar` / `Priya Srinivasan`; UC08 inbound PDF pipeline deployed |
| **Jira** | `jira-sync` | **PASS (Partial)** | Manual creation verified (`KAN-4`, `KAN-6`, `KAN-7`). Conflict-aware two-way sync (`STATUS_RANK` guard `stale_jira_status_ignored`, dynamic `/transitions`, `assigneeEmail` lookup) deployed. `KAN-7` currently has `jiraAssigneeAccountId: null` pending assignable Jira employee account mapping |
| **Google Drive** | `google-drive` | **PASS** | Real A4 PDF uploaded (`1TtJaKOAneM8hZAbBfcqb8Q64dxvLIt4U`), registered as `d253acdc-5950-4a01-8a48-9df0c0f6cd5f` (`Approved`, SHA-256: `afb9ea69a979ca9d706194395151350c6647056e0d84b501ee121bd1ef1f386c`) |
| **Gmail Reply** | `send-gmail-reply` | **PASS** | `KAN-7` draft `d91d0ac6-4674-4986-9577-ded27de799ad` delivered with real PDF attachment (`provider_message_id: 1a2be6c702df1b8f`), idempotently reconciled to `Replied` without resending |
| **Gemini AI** | `classify-email` | **Blocked (`429`)** | Live call returned `HTTP 429` (`Gemini free-tier rate limit exceeded. Please retry shortly.`). No paid billing enabled; no fabricated AI results |

## 2. Automated Test Suite (`npx vitest run`)
- `securityMigration.test.ts`: 3/3 passed
- `mailInboxSelectors.test.ts`: 4/4 passed
- `syncGmail.test.ts`: 9/9 passed
- `googleDrive.test.ts`: 11/11 passed
- `sendGmailReply.test.ts`: 14/14 passed
- `classifyAndJira.test.ts`: 13/13 passed
- `workflow.test.tsx`: 7/7 passed
- **Total:** `7` files, **`61/61` tests passed**

## 3. 50-Email AI Accuracy Evaluation Status
- **Status:** **Blocked** (external Gemini free-tier `HTTP 429` quota limit).
- **Evaluated via live AI:** `0 / 50` (not fabricated; unit tests above are **not** counted as the 50-email accuracy benchmark).
- **Required to complete:** Available Gemini free-tier quota or approved Claude API credentials (`AI_PROVIDER=claude`).
