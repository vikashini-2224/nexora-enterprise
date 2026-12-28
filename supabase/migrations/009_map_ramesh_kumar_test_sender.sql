-- Nexora Enterprise – Migration 009: Map Test Sender to Ramesh Kumar (Priya Srinivasan)
-- Review before executing in Supabase SQL Editor.
-- Does not delete emails, modify authentication, or touch Accordee CRM (md_*) tables.

BEGIN;

-- 1. Ensure Ramesh Kumar (CL001) is assigned to Priya Srinivasan
WITH priya AS (
  SELECT id FROM public.employees
  WHERE lower(email) = 'priya.srinivasan@nexora.test'
  LIMIT 1
)
INSERT INTO public.clients (client_code, name, primary_contact_name, assigned_employee_id, status)
SELECT 'CL001', 'Ramesh Kumar', 'Ramesh Kumar', priya.id, 'Active'
FROM priya
ON CONFLICT (client_code) DO UPDATE SET
  name = 'Ramesh Kumar',
  primary_contact_name = 'Ramesh Kumar',
  assigned_employee_id = EXCLUDED.assigned_employee_id,
  status = 'Active';

-- 2. Map vikhashinivenkat@gmail.com to Ramesh Kumar
WITH ramesh AS (
  SELECT id FROM public.clients WHERE client_code = 'CL001' LIMIT 1
)
INSERT INTO public.client_emails (client_id, email, is_primary)
SELECT ramesh.id, 'vikhashinivenkat@gmail.com', false
FROM ramesh
ON CONFLICT (lower(email)) DO UPDATE SET
  client_id = EXCLUDED.client_id;

-- 3. Link existing email_threads from vikhashinivenkat@gmail.com to Ramesh Kumar
UPDATE public.email_threads t
SET client_id = (SELECT id FROM public.clients WHERE client_code = 'CL001' LIMIT 1)
WHERE EXISTS (
  SELECT 1 FROM public.email_messages m
  WHERE m.thread_id = t.id
    AND lower(m.sender_email) = 'vikhashinivenkat@gmail.com'
);

COMMIT;
