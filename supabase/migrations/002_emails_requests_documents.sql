-- 002_emails_requests_documents.sql
-- Email threads, messages, requests (with 1-open-request-per-thread), and documents

CREATE TABLE IF NOT EXISTS email_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('gmail', 'outlook')),
  mailbox_id text NOT NULL,
  provider_thread_id text NOT NULL,
  client_id uuid REFERENCES clients(id) ON DELETE RESTRICT,
  subject text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_threads_provider_key
  ON email_threads (provider, mailbox_id, provider_thread_id);

CREATE TABLE IF NOT EXISTS email_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES email_threads(id) ON DELETE RESTRICT,
  provider_message_id text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('inbound', 'outbound')),
  sender_email text NOT NULL,
  recipient_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL DEFAULT '',
  ai_classification text,
  ai_confidence numeric(5,2),
  review_status text CHECK (review_status IN ('Pending Review', 'In Review', 'Waiting for Information', 'Approved', 'Linked to Existing Request', 'Dismissed')),
  review_reason text,
  ignored_reason text,
  reviewed_by uuid REFERENCES employees(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_email_messages_dedup
  ON email_messages (thread_id, provider_message_id);

CREATE TABLE IF NOT EXISTS requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code text UNIQUE NOT NULL,
  client_id uuid REFERENCES clients(id) ON DELETE RESTRICT,
  thread_id uuid NOT NULL REFERENCES email_threads(id) ON DELETE RESTRICT,
  owner_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  request_type text NOT NULL,
  subject text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Assigned', 'In Progress', 'Needs Review', 'Waiting on Client', 'Replied', 'Closed')),
  due_date date,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  replied_at timestamptz,
  closed_at timestamptz,
  jira_issue_key text UNIQUE,
  jira_sync_status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enforce at most ONE open request per email conversation
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_open_request_per_thread
  ON requests (thread_id) WHERE status <> 'Closed';

CREATE INDEX IF NOT EXISTS idx_requests_client ON requests (client_id);
CREATE INDEX IF NOT EXISTS idx_requests_owner ON requests (owner_id);

CREATE TABLE IF NOT EXISTS documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  financial_year text NOT NULL,
  name text NOT NULL,
  doc_type text NOT NULL,
  storage_provider text NOT NULL CHECK (storage_provider IN ('gdrive', 'onedrive', 'supabase')),
  storage_path text,
  status text NOT NULL DEFAULT 'Found' CHECK (status IN ('Found', 'Missing', 'Received', 'Approved')),
  source_message_id uuid REFERENCES email_messages(id) ON DELETE SET NULL,
  approved_by uuid REFERENCES employees(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS request_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES requests(id) ON DELETE RESTRICT,
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE RESTRICT,
  requirement_status text NOT NULL DEFAULT 'Required',
  UNIQUE (request_id, document_id)
);
