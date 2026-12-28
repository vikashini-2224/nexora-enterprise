-- Nexora Enterprise – Consolidated Read-Only Verification Query (JSON)
-- Run in Supabase Dashboard -> SQL Editor. No mutations.

SELECT json_build_object(
  'duplicate_auth_user_ids', (
    SELECT COALESCE(json_agg(row_to_json(d)), '[]'::json)
    FROM (
      SELECT auth_user_id, COUNT(*) AS count
      FROM public.employees
      WHERE auth_user_id IS NOT NULL
      GROUP BY auth_user_id
      HAVING COUNT(*) > 1
    ) d
  ),
  'active_employees', (
    SELECT COALESCE(json_agg(json_build_object(
      'id', id, 'email', email, 'role', role, 'status', status, 'has_auth_user', (auth_user_id IS NOT NULL)
    )), '[]'::json)
    FROM public.employees
    WHERE status = 'Active'
  ),
  'sync_gmail_columns', (
    SELECT COALESCE(json_agg(json_build_object(
      'table', table_name, 'column', column_name, 'type', data_type
    )), '[]'::json)
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'employees' AND column_name IN ('id', 'auth_user_id', 'role', 'status'))
        OR (table_name = 'client_emails' AND column_name IN ('client_id', 'email'))
        OR (table_name = 'email_threads' AND column_name IN ('id', 'provider', 'mailbox_id', 'provider_thread_id', 'client_id', 'subject'))
        OR (table_name = 'email_messages' AND column_name IN ('id', 'thread_id', 'provider_message_id', 'direction', 'sender_email', 'recipient_email', 'subject', 'body', 'review_status', 'review_reason'))
      )
  ),
  'unique_indexes', (
    SELECT COALESCE(json_agg(json_build_object(
      'table', tablename, 'index', indexname, 'def', indexdef
    )), '[]'::json)
    FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename IN ('employees', 'client_emails', 'email_threads', 'email_messages')
  ),
  'rls_policies', (
    SELECT COALESCE(json_agg(json_build_object(
      'table', tablename, 'policy', policyname, 'cmd', cmd, 'roles', roles
    )), '[]'::json)
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'employees', 'clients', 'client_emails', 'email_threads', 'email_messages',
        'email_drafts', 'activity_logs', 'daily_digests', 'digest_views',
        'reminder_deliveries', 'request_documents'
      )
  )
) AS nexora_verification;
