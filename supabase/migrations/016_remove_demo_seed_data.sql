-- 016_remove_demo_seed_data.sql
-- Removes ONLY synthetic demo records inserted by 011_demo_seed_data.sql.
-- Preserves all real Gmail messages, Jira-linked requests (KAN-4, KAN-5, KAN-6, KAN-7),
-- client records, employee accounts, and real Google Drive PDFs.
-- LOCAL PROPOSAL ONLY — Review and approve before executing in Supabase SQL Editor.
-- Does not touch any Accordee CRM (md_*) or unrelated tables.

BEGIN;

-- 1. Remove reminders & deliveries tied exclusively to synthetic DEMO-* requests
DELETE FROM public.reminder_deliveries
WHERE reminder_id IN (
  SELECT rem.id
  FROM public.reminders rem
  JOIN public.requests req ON req.id = rem.request_id
  WHERE req.request_code LIKE 'DEMO-%'
);

DELETE FROM public.reminders
WHERE request_id IN (
  SELECT id FROM public.requests WHERE request_code LIKE 'DEMO-%'
);

-- 2. Remove request_documents tied to synthetic DEMO-* requests or demo-placeholder documents
DELETE FROM public.request_documents
WHERE request_id IN (
  SELECT id FROM public.requests WHERE request_code LIKE 'DEMO-%'
) OR document_id IN (
  SELECT id FROM public.documents WHERE storage_path LIKE 'demo-placeholder%'
);

-- 3. Remove synthetic DEMO-* requests (preserves KAN-4, KAN-5, KAN-6, KAN-7 and all real Jira requests)
DELETE FROM public.requests
WHERE request_code LIKE 'DEMO-%'
  AND jira_issue_key IS NULL;

-- 4. Remove synthetic demo-placeholder document rows (preserves real Google Drive PDFs)
DELETE FROM public.documents
WHERE storage_path LIKE 'demo-placeholder%';

-- 5. Remove synthetic [DEMO] email messages and orphaned [DEMO] threads
DELETE FROM public.email_messages
WHERE subject LIKE '[DEMO]%';

DELETE FROM public.email_threads t
WHERE t.subject LIKE '[DEMO]%'
  AND NOT EXISTS (SELECT 1 FROM public.email_messages m WHERE m.thread_id = t.id)
  AND NOT EXISTS (SELECT 1 FROM public.requests r WHERE r.thread_id = t.id);

COMMIT;
