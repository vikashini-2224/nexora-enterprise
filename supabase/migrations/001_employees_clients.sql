-- 001_employees_clients.sql
-- Employees & Clients core tables with case-insensitive unique email indexes

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name text NOT NULL,
  email text NOT NULL,
  role text NOT NULL CHECK (role IN ('Manager', 'Employee')),
  designation text NOT NULL DEFAULT 'Accountant',
  status text NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_email_lower ON employees (lower(email));

CREATE TABLE IF NOT EXISTS clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_code text UNIQUE NOT NULL,
  name text NOT NULL,
  primary_contact_name text,
  assigned_employee_id uuid REFERENCES employees(id) ON DELETE SET NULL,
  doc_provider text CHECK (doc_provider IN ('gdrive', 'onedrive')),
  doc_folder_ref text,
  status text NOT NULL DEFAULT 'Onboarding' CHECK (status IN ('Active', 'Onboarding', 'Inactive', 'Archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clients_assigned_employee ON clients (assigned_employee_id);

CREATE TABLE IF NOT EXISTS client_emails (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  email text NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_client_emails_lower ON client_emails (lower(email));
CREATE INDEX IF NOT EXISTS idx_client_emails_client_id ON client_emails (client_id);
