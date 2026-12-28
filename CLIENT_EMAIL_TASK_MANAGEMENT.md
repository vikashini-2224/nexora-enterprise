# Client Email Task Management Website (Nexora)

> **Reference:** Based on *Intern use case: from email to assigned task* (26 Dec 2026) and the Nexora 10-screen UI design.

---

## 1. Project Scope

### In Scope
- Client email auto task creation (Outlook / Gmail test mailbox → Jira test project + Postgres/Supabase)
- Employee assignment, priority, due date, and "One View" workspace
- AI draft reply (Claude API) with mandatory human approval
- Document checklist, client folder search (Google Drive / OneDrive), and missing document reminder
- Overdue reminder (Day 2) and manager escalation (Day 4)
- Manager daily summary at 8:00 AM + "What changed since last look" on refresh
- Search, filter, status tracking, and natural-language Q&A (e.g., *"What is overdue for Client 3?"*)

### Out of Scope
- Payment gateway
- Client login portal
- Mobile app

---

## 2. Systems & Mock Setup

Everything runs on test accounts and invented emails. Never use a real client's name, email, or document.

| Part | Use | What It Does Here |
| :--- | :--- | :--- |
| **Email** | Outlook or Gmail test mailbox | Receives client questions and holds draft replies (kept separate so a second provider can be added without rewriting the app) |
| **Tasks** | Jira test project | Holds the task, assignee, due date, and status (two-way sync with One View) |
| **Database** | Postgres or Supabase | Links each email thread to its client and Jira task |
| **AI** | Claude API | Sorts emails, writes summaries, and drafts replies |
| **Files** | Google Drive or OneDrive test folder | Stores files by client and year; searched when a client asks for a document |
| **One View** | Web app (Nexora) | Brings requests, documents, reminders, and replies onto one screen |

### Mock Firm Setup
- **Shared Mailbox:** One `info@`-style test account.
- **Clients & Staff:** 10 invented clients and 4 staff members, with clear ownership and 2–3 sample PDFs per client folder.
- **Test Dataset:** 50 test emails (30 real requests, 10 newsletters/automated messages, 5 follow-ups, 5 from unknown senders) with ground-truth labels (type, client, assignee, needs task).

---

## 3. Actors
- **Employee:** Works on assigned tasks, reviews AI drafts, verifies documents, replies to clients.
- **Manager:** Assigns/reassigns tasks, clears Needs Review, monitors overdue escalations and 8:00 AM Daily Summary.
- **Client:** Sends emails, receives reminders, uploads/attaches documents.
- **System / AI:** Parses emails, creates/links Jira tasks, drafts replies, checks document checklists, sends reminders/escalations.

---

## 4. Authentication Flow
1. User opens website → **Login page**
2. Enter email and password
3. System validates credentials
4. Role check:
   - **Employee** → My Tasks Dashboard
   - **Manager** → Manager Dashboard + Daily Summary
5. Invalid login → Error message, retry
6. Forgot password → Reset link to email → New password
7. Session timeout → Auto logout
8. Logout → Back to login page

### Auth Requirements
- Password minimum 8 characters
- Only authorized users can access tasks
- Employee can see only assigned tasks
- Manager can see all tasks
- Passwords and API keys **never** go into the repository

---

## 5. Use Case Requirements

### UC1: New Client Email to Task
- **Actor:** Client, System, Employee
- **Precondition:** Client email received in shared mailbox
- **Main Flow:** Email received → System creates Jira task → Extract client, subject, priority, due date → Auto assign to client's staff member → Notification sent
- **Alternate Flow:** Cannot identify employee/client → Task stays Unassigned / Needs Review → Manager assigns manually
- **Postcondition:** Task visible in employee **My Tasks** and **One View**

### UC2: AI Draft Reply Approval (Document / Status Request)
- **Actor:** Employee, System
- **Precondition:** Task assigned to employee
- **Main Flow:** Open task → AI finds matching file in client folder (if requested) and generates draft reply → Employee reviews / edits → Approve → Send to client
- **Alternate Flow:** Draft not correct → Edit or regenerate draft
- **Postcondition:** Reply sent, status = `Replied`
- **Rule:** AI never sends without employee approval (except UC13 on test accounts)

### UC3: View My Tasks (Follow-Ups & Search)
- **Actor:** Employee
- **Precondition:** Employee logged in
- **Main Flow:** Dashboard → My Tasks list → Filter by status / priority / due date / overdue / waiting on client → Search by client → Open task
- **Alternate Flow:** Client sends a follow-up email (*"Any update on my tax?"*) → System links email to existing open task (no duplicate task) and drafts a status reply
- **Postcondition:** Employee sees only own tasks with full thread history

### UC4: Assign / Reassign Task (Newsletter / Automated Filtering)
- **Actor:** Manager, System
- **Precondition:** Task is unassigned, needs reassignment, or is a newsletter/automated email
- **Main Flow:** Open task → Select employee → Assign/Reassign → Employee notified (synced two-way with Jira)
- **Alternate Flow (Newsletter/Automated):** System ignores non-actionable email and keeps an audit record of why
- **Postcondition:** Task owner updated

### UC5: Needs Review
- **Actor:** Manager, Employee
- **Precondition:** Low AI confidence, unknown sender, sensitive, or unclear email
- **Main Flow:** System marks `Needs Review` → Manager checks in **Needs Review** screen → Picks right client/request type, approves/edits/assigns → Employee continues
- **Postcondition:** Task moves to `In Progress`

### UC6: Overdue Reminder & Escalation
- **Actor:** System, Employee, Manager
- **Precondition:** Due date crossed / request open after 2 days and not closed
- **Main Flow:** System detects overdue → Day 2: Automatic reminder to employee → Still pending by Day 4: Escalate alert to manager
- **Postcondition:** `Overdue` badge visible in Dashboard, My Tasks, and Reminders

### UC7: Documents Missing
- **Actor:** Employee, System, Client
- **Precondition:** Task needs documents
- **Main Flow:** Checklist check in **Documents** → Missing documents listed → Reminder drafted and approved → Sent to client → Status = `Waiting on Client`
- **Postcondition:** Pending document list updated

### UC8: Client Uploads Document (PDF Attachment)
- **Actor:** Client, System, Employee
- **Precondition:** Document reminder sent or client emails PDF attachment
- **Main Flow:** Client uploads/attaches PDF → System saves file to the right client & year folder, links it to the task, and updates checklist → Employee notified → Verify document
- **Alternate Flow:** Wrong / unclear document → Request again
- **Postcondition:** Checklist item marked `Done`

### UC9: Reply and Close Task
- **Actor:** Employee
- **Precondition:** Reply ready, documents checked
- **Main Flow:** Send reply → Status = `Replied` → Check pending items → No pending → Close task
- **Alternate Flow:** Pending items exist → Keep open, status = `Waiting on Client`
- **Postcondition:** Status = `Closed`

### UC10: Daily Summary (8:00 AM) & Refresh
- **Actor:** Manager, System
- **Precondition:** Manager logged in
- **Main Flow:** 8:00 AM every working day, full summary generated (New, Overdue, Unassigned, Waiting on Client counts) → On refresh, show only what changed since last look (with full summary one click away)
- **Postcondition:** Manager sees full day status in one screen

### Stretch Goals (UC11–UC13)
- **UC11 (Meeting Request):** *"Can I meet you next week?"* → Suggest free times from Outlook/Google Calendar and draft a reply.
- **UC12 (General Tax Question):** Draft an answer for a qualified person to check.
- **UC13 (Auto-Send on Test Accounts):** A document request that passes every safety check (sender matches client record + exactly one file matches request) sends automatically on test accounts only.

---

## 6. Task Status Flow
`New` → `Assigned` → `In Progress` → `Needs Review` / `Waiting on Client` → `Replied` → `Closed`

- `Overdue` is a badge applied on any open status.
- Each email conversation links to **one open task** so follow-ups never create duplicate tasks.

---

## 7. Functional & Non-Functional Requirements

### Functional Requirements
- Login, logout, forgot password, role-based dashboard
- Task create, assign, reassign, close (two-way sync with Jira)
- AI draft, edit, approve, send
- Document checklist, upload/save to client folder, verify
- Reminder (Day 2) and escalation (Day 4), plus pause/manage reminders
- Search, filter, and natural-language Q&A
- Daily summary (8:00 AM) and incremental refresh

### Non-Functional Requirements
- Fast loading dashboard (find any request and its owner in under 10 seconds)
- Secure login, data privacy, no secrets/API keys in repo
- Mobile responsive full-screen UI
- No email sent without human approval (except UC13 on test accounts)
- Audit log: who assigned, replied, closed, and when

---

## 8. Use Case Screens (Nexora UI)

<!-- Add screenshots below each use case -->
![Nexora Use Case Screens 1 to 10](usecase_1_to_10.png)

| Screen | Mapped Use Cases & Purpose |
| :--- | :--- |
| **1. Dashboard** | Overview KPIs (New, Overdue, Unassigned, Waiting on Client), Work Overview, Due This Week, Recent Work |
| **2. Mail Inbox** | **UC1, UC2, UC3:** Client email threads, attachments, AI Summary, one-click Create Task / Draft Reply |
| **3. My Tasks** | **UC3, UC9:** Employee-scoped task list with status tabs, priority/due date filters, search, and progress |
| **4. Needs Review** | **UC5:** Low-confidence / unknown-sender queue with AI Confidence %, uncertainty reason, and quick Review/Assign |
| **5. Daily Summary** | **UC10:** 8:00 AM summary counts, *"What changed since last look"*, *"Needs your attention"*, and Ask AI bar |
| **6. Clients** | Client directory, engagement status, assigned employee, open requests, and last email |
| **7. Employees** | **UC4:** Staff directory, roles, assigned clients, open/overdue tasks, workload %, and availability status |
| **8. Documents** | **UC2, UC7, UC8:** Client/year folders, document checklist, missing documents, and *"Ready to Send"* approval |
| **9. Reminders** | **UC6, UC7:** Automated workflow (Day 2 reminder → Day 4 manager alert), active reminders, and missing-doc tracker |
| **10. Settings** | Firm profile, Email/Jira/Drive connections, AI Confidence Threshold (e.g. 85%), and 8:00 AM Daily Summary config |

---

## 9. Acceptance Criteria
- [ ] New email creates task automatically (no duplicates on follow-ups)
- [ ] Employee sees only assigned tasks
- [ ] AI draft needs approval before send
- [ ] Missing document reminder works
- [ ] Overdue task shows alert (Day 2 owner, Day 4 manager)
- [ ] Closed task cannot be edited
- [ ] Daily summary shows correct counts at 8:00 AM
- [ ] Refresh shows what changed since last look
- [ ] At least 45 of 50 test emails handled correctly

---

## 10. Development Plan
1. **UI Screens** – Build all 10 Nexora screens (One View)
2. **Authentication & Roles** – Login, role-based routing, session timeout
3. **Task Management** – Two-way Jira sync + Postgres/Supabase linking
4. **Email Integration** – Decoupled Outlook/Gmail provider + thread-to-task deduplication
5. **AI Draft Reply** – Claude API sorting, summarizing, and draft generation
6. **Document Checklist** – Google Drive/OneDrive client-year folder search & verification
7. **Reminders & Daily Summary** – Day 2/4 escalation + 8:00 AM summary & incremental refresh
8. **Testing** – Run all 50 test emails and verify UC1–UC10 end-to-end
