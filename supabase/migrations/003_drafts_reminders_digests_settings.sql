-- 003_drafts_reminders_digests_settings.sql
-- AI drafts, reminders, append-only activity logs, daily digests, and settings

CREATE TABLE IF NOT EXISTS email_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES requests(id) ON DELETE RESTRICT,
  thread_id uuid NOT NULL REFERENCES email_threads(id) ON DELETE RESTRICT,
  draft_type text NOT NULL,
  recipient_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Approved', 'Sent', 'Failed')),
  approved_by uuid REFERENCES employees(id) ON DELETE SET NULL,
  approved_at timestamptz,
  sent_at timestamptz,
  provider_message_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES requests(id) ON DELETE RESTRICT,
  stage text NOT NULL CHECK (stage IN ('Day 2', 'Day 4', 'Missing Doc')),
  paused boolean NOT NULL DEFAULT false,
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'Scheduled' CHECK (status IN ('Scheduled', 'Sent', 'Paused', 'Cancelled')),
  UNIQUE (request_id, stage)
);

CREATE TABLE IF NOT EXISTS reminder_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reminder_id uuid NOT NULL REFERENCES reminders(id) ON DELETE RESTRICT,
  recipient text NOT NULL,
  attempt_no integer NOT NULL DEFAULT 1,
  status text NOT NULL CHECK (status IN ('Sent', 'Failed')),
  sent_at timestamptz NOT NULL DEFAULT now(),
  error_reason text
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  actor_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  action text NOT NULL,
  previous_value jsonb,
  new_value jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_digests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  digest_date date UNIQUE NOT NULL,
  manager_id uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  new_count integer NOT NULL DEFAULT 0,
  overdue_count integer NOT NULL DEFAULT 0,
  unassigned_count integer NOT NULL DEFAULT 0,
  waiting_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'Scheduled',
  sent_at timestamptz
);

CREATE TABLE IF NOT EXISTS digest_views (
  user_id uuid PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
  last_viewed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS workspace_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_name text NOT NULL DEFAULT 'Nexora Accounting LLP',
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  working_days text[] NOT NULL DEFAULT ARRAY['Mon','Tue','Wed','Thu','Fri'],
  ai_confidence_threshold integer NOT NULL DEFAULT 85 CHECK (ai_confidence_threshold BETWEEN 50 AND 95),
  uc13_enabled boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS integration_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text UNIQUE NOT NULL,
  account_label text,
  status text NOT NULL DEFAULT 'Not Connected',
  last_sync_at timestamptz
);
