-- Nexora Enterprise – Migration 011: Idempotent Demo Seed Data
-- Preserves KAN-4, existing Gmail messages, client_emails, and auth_user_id mappings.
-- Clearly marks synthetic records as [DEMO]. Does not touch Accordee CRM (md_*) tables.

BEGIN;

-- 1. Seed 50 demo email_threads & email_messages (30 requests, 10 automated, 5 follow-ups, 5 unknown)
WITH emp AS (
  SELECT id, full_name FROM public.employees WHERE status = 'Active'
),
cli AS (
  SELECT id, client_code, name, assigned_employee_id FROM public.clients WHERE client_code LIKE 'CL%'
),
seed_threads AS (
  SELECT
    gs AS n,
    'demo-thread-' || lpad(gs::text, 3, '0') AS provider_thread_id,
    CASE
      WHEN gs <= 30 THEN (ARRAY['Income Tax Return', 'GST Return Filing', 'Invoice Query', 'TDS Certificate', 'Financial Statements', 'Payroll', 'Missing Documents', 'Tax Audit'])[1 + (gs % 8)]
      WHEN gs <= 40 THEN 'Automated Newsletter #' || gs
      WHEN gs <= 45 THEN 'Follow-up on Tax Return #' || gs
      ELSE 'New Inquiry #' || gs
    END AS subject,
    CASE
      WHEN gs <= 45 THEN (SELECT id FROM cli ORDER BY client_code OFFSET (gs % GREATEST((SELECT COUNT(*) FROM cli), 1)) LIMIT 1)
      ELSE NULL
    END AS client_id
  FROM generate_series(1, 50) AS gs
)
INSERT INTO public.email_threads (provider, mailbox_id, provider_thread_id, client_id, subject)
SELECT 'gmail', 'demo-seed', provider_thread_id, client_id, '[DEMO] ' || subject
FROM seed_threads
ON CONFLICT (provider, mailbox_id, provider_thread_id) DO NOTHING;

INSERT INTO public.email_messages (
  thread_id, provider_message_id, direction, sender_email, recipient_email,
  subject, body, received_at, review_status, review_reason, ignored_reason
)
SELECT
  t.id,
  'demo-msg-' || replace(t.provider_thread_id, 'demo-thread-', ''),
  'inbound',
  CASE
    WHEN t.client_id IS NULL THEN 'unknown.sender' || replace(t.provider_thread_id, 'demo-thread-', '') || '@example.com'
    WHEN t.subject LIKE '%Automated Newsletter%' THEN 'newsletter@example.com'
    ELSE 'client' || replace(t.provider_thread_id, 'demo-thread-', '') || '@example.com'
  END,
  'vikhashinijuju@gmail.com',
  t.subject,
  'Synthetic demo email body for ' || t.subject,
  now() - (interval '1 hour' * (substring(t.provider_thread_id from '[0-9]+$')::int)),
  CASE
    WHEN t.subject LIKE '%Automated Newsletter%' THEN 'Dismissed'
    WHEN t.client_id IS NULL THEN 'Pending Review'
    ELSE 'Approved'
  END,
  CASE
    WHEN t.client_id IS NULL THEN 'Unknown sender'
    ELSE NULL
  END,
  CASE
    WHEN t.subject LIKE '%Automated Newsletter%' THEN 'Automated newsletter/promotional email'
    ELSE NULL
  END
FROM public.email_threads t
WHERE t.mailbox_id = 'demo-seed'
ON CONFLICT (thread_id, provider_message_id) DO NOTHING;

-- 2. Seed 30 demo requests (preserving KAN-4)
INSERT INTO public.requests (
  request_code, client_id, thread_id, owner_id, request_type, subject, status, due_date, jira_issue_key, jira_sync_status
)
SELECT
  'DEMO-' || lpad(gs::text, 3, '0'),
  t.client_id,
  t.id,
  c.assigned_employee_id,
  (ARRAY['Tax Return', 'GST Filing', 'TDS', 'Accounting', 'Audit', 'Compliance'])[1 + (gs % 6)],
  t.subject,
  (ARRAY['New', 'Assigned', 'In Progress', 'Waiting on Client', 'Replied', 'Closed'])[1 + (gs % 6)],
  now() + (interval '1 day' * ((gs % 7) - 2)),
  NULL,
  'pending'
FROM generate_series(1, 30) AS gs
JOIN public.email_threads t ON t.provider_thread_id = 'demo-thread-' || lpad(gs::text, 3, '0') AND t.mailbox_id = 'demo-seed'
LEFT JOIN public.clients c ON c.id = t.client_id
ON CONFLICT (request_code) DO NOTHING;

-- 3. Seed 20 demo documents
INSERT INTO public.documents (client_id, financial_year, name, doc_type, storage_provider, storage_path, status)
SELECT
  c.id,
  '2025-26',
  'Demo_Doc_' || lpad(gs::text, 2, '0') || '.pdf',
  (ARRAY['Tax Return', 'GST Working Papers', 'TDS Certificate', 'Financial Statement'])[1 + (gs % 4)],
  'gdrive',
  'demo-placeholder-' || gs,
  (ARRAY['Received', 'Missing', 'Found', 'Approved'])[1 + (gs % 4)]
FROM generate_series(1, 20) AS gs
JOIN LATERAL (
  SELECT id FROM public.clients WHERE client_code LIKE 'CL%' ORDER BY client_code OFFSET (gs % GREATEST((SELECT COUNT(*) FROM public.clients WHERE client_code LIKE 'CL%'), 1)) LIMIT 1
) c ON true
WHERE NOT EXISTS (
  SELECT 1 FROM public.documents d WHERE d.name = 'Demo_Doc_' || lpad(gs::text, 2, '0') || '.pdf'
);

-- 4. Seed 8 demo reminders
INSERT INTO public.reminders (request_id, stage, paused, scheduled_for, status)
SELECT
  r.id,
  CASE WHEN gs % 2 = 0 THEN 'Day 4' ELSE 'Day 2' END,
  (gs % 3 = 0),
  now() + (interval '1 day' * (gs % 3)),
  (ARRAY['Scheduled', 'Sent', 'Paused'])[1 + (gs % 3)]
FROM generate_series(1, 8) AS gs
JOIN public.requests r ON r.request_code = 'DEMO-' || lpad(gs::text, 3, '0')
ON CONFLICT (request_id, stage) DO NOTHING;

COMMIT;
