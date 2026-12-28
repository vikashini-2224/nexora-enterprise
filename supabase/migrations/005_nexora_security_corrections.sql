-- Nexora Enterprise – Migration 005: Database Security Corrections
-- Local migration only. Do not apply until remote schema parity is confirmed.
-- Does not touch any Accordee CRM (md_*) or unrelated tables.

-- ============================================================================
-- 1. Secure public.current_employee_role()
-- ============================================================================
CREATE OR REPLACE FUNCTION public.current_employee_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT e.role
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.status = 'Active'
    AND e.role IN ('Manager', 'Employee')
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.current_employee_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_employee_role() TO authenticated;

-- ============================================================================
-- 2. Add missing RLS policies for the 5 unprotected Nexora tables
-- ============================================================================

-- 2a. client_emails: Employees can read; Managers can manage mappings
DROP POLICY IF EXISTS "client_emails_select_staff" ON public.client_emails;
CREATE POLICY "client_emails_select_staff"
  ON public.client_emails FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "client_emails_manage_manager" ON public.client_emails;
CREATE POLICY "client_emails_manage_manager"
  ON public.client_emails FOR ALL TO authenticated
  USING (public.current_employee_role() = 'Manager')
  WITH CHECK (public.current_employee_role() = 'Manager');

-- 2b. daily_digests: Staff can read; writes reserved for service_role
DROP POLICY IF EXISTS "daily_digests_select_staff" ON public.daily_digests;
CREATE POLICY "daily_digests_select_staff"
  ON public.daily_digests FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

-- 2c. digest_views: Staff can read/insert/update
DROP POLICY IF EXISTS "digest_views_own_select" ON public.digest_views;
CREATE POLICY "digest_views_own_select"
  ON public.digest_views FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "digest_views_own_insert" ON public.digest_views;
CREATE POLICY "digest_views_own_insert"
  ON public.digest_views FOR INSERT TO authenticated
  WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "digest_views_own_update" ON public.digest_views;
CREATE POLICY "digest_views_own_update"
  ON public.digest_views FOR UPDATE TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'))
  WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));

-- 2d. reminder_deliveries: Staff can read; writes reserved for service_role
DROP POLICY IF EXISTS "reminder_deliveries_select_staff" ON public.reminder_deliveries;
CREATE POLICY "reminder_deliveries_select_staff"
  ON public.reminder_deliveries FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

-- 2e. request_documents: Staff can read/insert/update; Managers can delete
DROP POLICY IF EXISTS "request_documents_select_staff" ON public.request_documents;
CREATE POLICY "request_documents_select_staff"
  ON public.request_documents FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "request_documents_insert_staff" ON public.request_documents;
CREATE POLICY "request_documents_insert_staff"
  ON public.request_documents FOR INSERT TO authenticated
  WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "request_documents_update_staff" ON public.request_documents;
CREATE POLICY "request_documents_update_staff"
  ON public.request_documents FOR UPDATE TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'))
  WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "request_documents_delete_manager" ON public.request_documents;
CREATE POLICY "request_documents_delete_manager"
  ON public.request_documents FOR DELETE TO authenticated
  USING (public.current_employee_role() = 'Manager');

-- ============================================================================
-- 3. Restrict email_threads, email_messages, email_drafts, and activity_logs
-- ============================================================================

-- 3a. email_threads: Staff can SELECT and UPDATE (classification); INSERT/DELETE via service_role
DROP POLICY IF EXISTS "Active staff workflow access email_threads" ON public.email_threads;
DROP POLICY IF EXISTS "email_threads_select_staff" ON public.email_threads;
CREATE POLICY "email_threads_select_staff"
  ON public.email_threads FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "email_threads_update_staff" ON public.email_threads;
CREATE POLICY "email_threads_update_staff"
  ON public.email_threads FOR UPDATE TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'))
  WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));

-- 3b. email_messages: Staff can SELECT and UPDATE (review_status/reason); INSERT/DELETE via service_role
DROP POLICY IF EXISTS "Active staff workflow access email_messages" ON public.email_messages;
DROP POLICY IF EXISTS "email_messages_select_staff" ON public.email_messages;
CREATE POLICY "email_messages_select_staff"
  ON public.email_messages FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "email_messages_update_staff" ON public.email_messages;
CREATE POLICY "email_messages_update_staff"
  ON public.email_messages FOR UPDATE TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'))
  WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));

-- 3c. email_drafts: Staff can SELECT/INSERT/UPDATE, but cannot forge 'Sent' status
DROP POLICY IF EXISTS "Active staff workflow access email_drafts" ON public.email_drafts;
DROP POLICY IF EXISTS "email_drafts_select_staff" ON public.email_drafts;
CREATE POLICY "email_drafts_select_staff"
  ON public.email_drafts FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "email_drafts_insert_staff" ON public.email_drafts;
CREATE POLICY "email_drafts_insert_staff"
  ON public.email_drafts FOR INSERT TO authenticated
  WITH CHECK (
    public.current_employee_role() IN ('Manager', 'Employee')
    AND status <> 'Sent'
  );

DROP POLICY IF EXISTS "email_drafts_update_staff" ON public.email_drafts;
CREATE POLICY "email_drafts_update_staff"
  ON public.email_drafts FOR UPDATE TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'))
  WITH CHECK (
    public.current_employee_role() IN ('Manager', 'Employee')
    AND status <> 'Sent'
  );

-- 3d. activity_logs: Use actual remote policy names (append-only for authenticated staff)
DROP POLICY IF EXISTS "Active staff read activity_logs" ON public.activity_logs;
CREATE POLICY "Active staff read activity_logs"
  ON public.activity_logs FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "Active staff insert activity_logs" ON public.activity_logs;
CREATE POLICY "Active staff insert activity_logs"
  ON public.activity_logs FOR INSERT TO authenticated
  WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));
