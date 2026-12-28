-- supabase/seed.sql
-- Fictional demo data for Nexora Enterprise (safe to re-run)

INSERT INTO employees (full_name, email, role, designation, status)
VALUES
  ('Sarah Lin', 'sarah.lin@nexora.test', 'Employee', 'Senior Accountant', 'Active'),
  ('Rohan Kapoor', 'rohan.kapoor@nexora.test', 'Employee', 'Accountant', 'Active'),
  ('Emily Chen', 'emily.chen@nexora.test', 'Employee', 'Reviewer', 'Active'),
  ('Daniel Osei', 'daniel.osei@nexora.test', 'Employee', 'Accountant', 'Active')
ON CONFLICT DO NOTHING;

INSERT INTO clients (client_code, name, primary_contact_name, assigned_employee_id, doc_provider, doc_folder_ref, status)
SELECT 'CL-101', 'Acme Global', 'Sophie Martin', id, 'gdrive', 'Acme Global/2026', 'Active'
FROM employees WHERE email = 'sarah.lin@nexora.test'
ON CONFLICT (client_code) DO NOTHING;

INSERT INTO clients (client_code, name, primary_contact_name, assigned_employee_id, doc_provider, doc_folder_ref, status)
SELECT 'CL-102', 'Vertex Labs', 'David Chen', id, 'gdrive', 'Vertex Labs/2026', 'Active'
FROM employees WHERE email = 'rohan.kapoor@nexora.test'
ON CONFLICT (client_code) DO NOTHING;

INSERT INTO clients (client_code, name, primary_contact_name, assigned_employee_id, doc_provider, doc_folder_ref, status)
SELECT 'CL-103', 'Sterling Partners', 'Priya Mehta', id, 'gdrive', 'Sterling Partners/2026', 'Active'
FROM employees WHERE email = 'emily.chen@nexora.test'
ON CONFLICT (client_code) DO NOTHING;

INSERT INTO clients (client_code, name, primary_contact_name, assigned_employee_id, doc_provider, doc_folder_ref, status)
SELECT 'CL-104', 'Globex Corp', 'Michael Park', id, 'gdrive', 'Globex Corp/2026', 'Active'
FROM employees WHERE email = 'sarah.lin@nexora.test'
ON CONFLICT (client_code) DO NOTHING;

INSERT INTO clients (client_code, name, primary_contact_name, assigned_employee_id, doc_provider, doc_folder_ref, status)
SELECT 'CL-105', 'Kite Retail', 'Elena Rostova', id, 'gdrive', 'Kite Retail/2026', 'Onboarding'
FROM employees WHERE email = 'daniel.osei@nexora.test'
ON CONFLICT (client_code) DO NOTHING;

INSERT INTO workspace_settings (workspace_name, timezone, ai_confidence_threshold, uc13_enabled)
VALUES ('Nexora Accounting LLP', 'Asia/Kolkata', 85, false)
ON CONFLICT DO NOTHING;
