-- Nexora Enterprise – Migration 008: Employee Master Data & Auth Mapping
-- Preserves existing employee UUIDs, client ownership, and Manager auth_user_id.
-- Does not touch any Accordee CRM (md_*) or unrelated tables.

BEGIN;

-- 1. Update 4 demo employees' full_name and email (preserving UUIDs)
UPDATE public.employees
SET full_name = 'Priya Srinivasan',
    email = 'priya.srinivasan@nexora.test'
WHERE lower(email) IN ('sarah.lin@nexora.test', 'priya.srinivasan@nexora.test')
   OR full_name IN ('Sarah Lin', 'Priya Srinivasan');

UPDATE public.employees
SET full_name = 'Arun Kumar',
    email = 'arun.kumar@nexora.test'
WHERE lower(email) IN ('rohan.kapoor@nexora.test', 'arun.kumar@nexora.test')
   OR full_name IN ('Rohan Kapoor', 'Arun Kumar');

UPDATE public.employees
SET full_name = 'Divya Nair',
    email = 'divya.nair@nexora.test'
WHERE lower(email) IN ('emily.chen@nexora.test', 'divya.nair@nexora.test')
   OR full_name IN ('Emily Chen', 'Divya Nair');

UPDATE public.employees
SET full_name = 'Naveen Reddy',
    email = 'naveen.reddy@nexora.test'
WHERE lower(email) IN ('daniel.osei@nexora.test', 'naveen.reddy@nexora.test')
   OR full_name IN ('Daniel Osei', 'Naveen Reddy');

-- 2. Ensure Manager Vikashini preserves existing email & auth_user_id
UPDATE public.employees
SET full_name = 'Vikashini',
    role = 'Manager',
    status = 'Active'
WHERE lower(email) = 'vikhashinijuju@gmail.com';

-- 3. Link auth_user_id for provisioned Supabase Auth users matching employee email
UPDATE public.employees e
SET auth_user_id = u.id
FROM auth.users u
WHERE lower(e.email) = lower(u.email)
  AND e.auth_user_id IS DISTINCT FROM u.id;

-- 4. Validate all 5 employees have non-null, unique auth_user_id mappings
DO $$
DECLARE
  mapped_count integer;
  distinct_count integer;
BEGIN
  SELECT COUNT(*), COUNT(DISTINCT auth_user_id)
  INTO mapped_count, distinct_count
  FROM public.employees
  WHERE lower(email) IN (
    'vikhashinijuju@gmail.com',
    'priya.srinivasan@nexora.test',
    'arun.kumar@nexora.test',
    'divya.nair@nexora.test',
    'naveen.reddy@nexora.test'
  )
  AND auth_user_id IS NOT NULL;

  IF mapped_count <> 5 OR distinct_count <> 5 THEN
    RAISE EXCEPTION 'Expected 5 unique auth_user_id mappings, found mapped=% distinct=%', mapped_count, distinct_count;
  END IF;
END $$;

COMMIT;
