-- 012_client_registration_rls.sql
-- Minimal grants and Manager-only RLS policies for client registration & thread linking

BEGIN;

GRANT INSERT ON public.clients TO authenticated;
GRANT INSERT ON public.client_emails TO authenticated;
GRANT UPDATE ON public.email_threads TO authenticated;
GRANT UPDATE ON public.email_messages TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'clients' AND policyname = 'clients_insert_manager'
  ) THEN
    CREATE POLICY clients_insert_manager ON public.clients
      FOR INSERT TO authenticated
      WITH CHECK (public.current_employee_role() = 'Manager');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'client_emails' AND policyname = 'client_emails_insert_manager'
  ) THEN
    CREATE POLICY client_emails_insert_manager ON public.client_emails
      FOR INSERT TO authenticated
      WITH CHECK (public.current_employee_role() = 'Manager');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'email_threads' AND policyname = 'email_threads_update_active_staff'
  ) THEN
    CREATE POLICY email_threads_update_active_staff ON public.email_threads
      FOR UPDATE TO authenticated
      USING (public.current_employee_role() IN ('Manager', 'Employee'))
      WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'email_messages' AND policyname = 'email_messages_update_active_staff'
  ) THEN
    CREATE POLICY email_messages_update_active_staff ON public.email_messages
      FOR UPDATE TO authenticated
      USING (public.current_employee_role() IN ('Manager', 'Employee'))
      WITH CHECK (public.current_employee_role() IN ('Manager', 'Employee'));
  END IF;
END $$;

COMMIT;
