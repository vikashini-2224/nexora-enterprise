-- Nexora Enterprise – Migration 006: South Indian Demo Data (Idempotent)
-- Updates demo employee and client names without creating duplicates.
-- Preserves primary keys, auth_user_id, existing credentials, and verified client_emails.
-- Does not touch any Accordee CRM (md_*) or unrelated tables.

-- ============================================================================
-- 1. Update Demo Employees (preserving id, auth_user_id, and existing Manager)
-- ============================================================================
UPDATE public.employees
SET full_name = 'Vikashini', role = 'Manager', status = 'Active'
WHERE role = 'Manager' AND status = 'Active';

UPDATE public.employees
SET full_name = 'Priya Srinivasan', role = 'Employee', status = 'Active'
WHERE lower(email) = 'sarah.lin@nexora.test' OR full_name = 'Sarah Lin';

UPDATE public.employees
SET full_name = 'Arun Kumar', role = 'Employee', status = 'Active'
WHERE lower(email) = 'rohan.kapoor@nexora.test' OR full_name = 'Rohan Kapoor';

UPDATE public.employees
SET full_name = 'Divya Nair', role = 'Employee', status = 'Active'
WHERE lower(email) = 'emily.chen@nexora.test' OR full_name = 'Emily Chen';

UPDATE public.employees
SET full_name = 'Naveen Reddy', role = 'Employee', status = 'Active'
WHERE lower(email) = 'daniel.osei@nexora.test' OR full_name = 'Daniel Osei';

-- ============================================================================
-- 2. Upsert 10 Demo Clients (CL001-CL010) mapped to actual employee IDs
-- ============================================================================
WITH emp AS (
  SELECT
    (SELECT id FROM public.employees WHERE full_name = 'Priya Srinivasan' LIMIT 1) AS priya_id,
    (SELECT id FROM public.employees WHERE full_name = 'Arun Kumar' LIMIT 1) AS arun_id,
    (SELECT id FROM public.employees WHERE full_name = 'Divya Nair' LIMIT 1) AS divya_id,
    (SELECT id FROM public.employees WHERE full_name = 'Naveen Reddy' LIMIT 1) AS naveen_id
),
demo_clients(client_code, name, primary_contact_name, assigned_employee_id, email) AS (
  SELECT 'CL001', 'Ramesh Kumar',      'Ramesh Kumar',      priya_id,  'ramesh.kumar@example.com'      FROM emp UNION ALL
  SELECT 'CL002', 'Lakshmi Narayanan', 'Lakshmi Narayanan', priya_id,  'lakshmi.narayanan@example.com' FROM emp UNION ALL
  SELECT 'CL003', 'Suresh Babu',       'Suresh Babu',       priya_id,  'suresh.babu@example.com'       FROM emp UNION ALL
  SELECT 'CL004', 'Meena Krishnan',    'Meena Krishnan',    arun_id,   'meena.krishnan@example.com'    FROM emp UNION ALL
  SELECT 'CL005', 'Vijay Anand',       'Vijay Anand',       arun_id,   'vijay.anand@example.com'       FROM emp UNION ALL
  SELECT 'CL006', 'Rajesh Menon',      'Rajesh Menon',      arun_id,   'rajesh.menon@example.com'      FROM emp UNION ALL
  SELECT 'CL007', 'Kavitha Rao',       'Kavitha Rao',       divya_id,  'kavitha.rao@example.com'       FROM emp UNION ALL
  SELECT 'CL008', 'Senthil Kumar',     'Senthil Kumar',     divya_id,  'senthil.kumar@example.com'     FROM emp UNION ALL
  SELECT 'CL009', 'Prakash Reddy',     'Prakash Reddy',     naveen_id, 'prakash.reddy@example.com'     FROM emp UNION ALL
  SELECT 'CL010', 'Anitha Shetty',     'Anitha Shetty',     naveen_id, 'anitha.shetty@example.com'     FROM emp
)
INSERT INTO public.clients (client_code, name, primary_contact_name, assigned_employee_id, status)
SELECT client_code, name, primary_contact_name, assigned_employee_id, 'Active'
FROM demo_clients
ON CONFLICT (client_code) DO UPDATE SET
  name = EXCLUDED.name,
  primary_contact_name = EXCLUDED.primary_contact_name,
  assigned_employee_id = EXCLUDED.assigned_employee_id,
  status = 'Active';

-- ============================================================================
-- 3. Insert fictional @example.com client_emails without overwriting existing
-- ============================================================================
INSERT INTO public.client_emails (client_id, email, is_primary)
SELECT c.id, v.email, true
FROM (VALUES
  ('CL001', 'ramesh.kumar@example.com'),
  ('CL002', 'lakshmi.narayanan@example.com'),
  ('CL003', 'suresh.babu@example.com'),
  ('CL004', 'meena.krishnan@example.com'),
  ('CL005', 'vijay.anand@example.com'),
  ('CL006', 'rajesh.menon@example.com'),
  ('CL007', 'kavitha.rao@example.com'),
  ('CL008', 'senthil.kumar@example.com'),
  ('CL009', 'prakash.reddy@example.com'),
  ('CL010', 'anitha.shetty@example.com')
) AS v(client_code, email)
JOIN public.clients c ON c.client_code = v.client_code
ON CONFLICT DO NOTHING;
