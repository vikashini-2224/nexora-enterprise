-- 004_rls_policies.sql
-- Row Level Security for Manager and Employee roles

CREATE OR REPLACE FUNCTION current_employee_role()
RETURNS text
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT role FROM employees
  WHERE auth_user_id = auth.uid() AND status = 'Active'
  LIMIT 1;
$$;

ALTER TABLE employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE request_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_digests ENABLE ROW LEVEL SECURITY;
ALTER TABLE digest_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE integration_settings ENABLE ROW LEVEL SECURITY;

-- Active staff can read core directory & workflow tables
CREATE POLICY "Active staff read employees" ON employees
  FOR SELECT USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Managers manage employees" ON employees
  FOR ALL USING (current_employee_role() = 'Manager');

CREATE POLICY "Active staff read clients" ON clients
  FOR SELECT USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Managers manage clients" ON clients
  FOR ALL USING (current_employee_role() = 'Manager');

CREATE POLICY "Active staff workflow access requests" ON requests
  FOR ALL USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Active staff workflow access email_threads" ON email_threads
  FOR ALL USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Active staff workflow access email_messages" ON email_messages
  FOR ALL USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Active staff workflow access documents" ON documents
  FOR ALL USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Active staff workflow access email_drafts" ON email_drafts
  FOR ALL USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Active staff workflow access reminders" ON reminders
  FOR ALL USING (current_employee_role() IN ('Manager', 'Employee'));

-- Append-only activity logs (INSERT + SELECT only)
CREATE POLICY "Active staff read activity_logs" ON activity_logs
  FOR SELECT USING (current_employee_role() IN ('Manager', 'Employee'));

CREATE POLICY "Active staff insert activity_logs" ON activity_logs
  FOR INSERT WITH CHECK (current_employee_role() IN ('Manager', 'Employee'));

-- Manager-only settings
CREATE POLICY "Managers manage workspace_settings" ON workspace_settings
  FOR ALL USING (current_employee_role() = 'Manager');

CREATE POLICY "Managers manage integration_settings" ON integration_settings
  FOR ALL USING (current_employee_role() = 'Manager');
