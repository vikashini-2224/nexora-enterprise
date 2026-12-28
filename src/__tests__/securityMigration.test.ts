import { describe, expect, it } from 'vitest';
import sql from '../../supabase/migrations/005_nexora_security_corrections.sql?raw';

describe('005_nexora_security_corrections.sql', () => {

  it('secures current_employee_role() with fixed search_path and restricted execute grants', () => {
    expect(sql).toContain("SET search_path = ''");
    expect(sql).toContain('FROM public.employees');
    expect(sql).toContain('REVOKE ALL ON FUNCTION public.current_employee_role() FROM PUBLIC');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.current_employee_role() TO authenticated');
  });

  it('adds RLS policies for all 5 previously unprotected Nexora tables', () => {
    for (const table of [
      'client_emails',
      'daily_digests',
      'digest_views',
      'reminder_deliveries',
      'request_documents',
    ]) {
      expect(sql).toContain(`ON public.${table}`);
    }
  });

  it('uses actual remote activity_logs policy names and never modifies Accordee CRM tables', () => {
    expect(sql).toContain('Active staff read activity_logs');
    expect(sql).toContain('Active staff insert activity_logs');
    expect(sql).not.toContain('activity_logs FOR UPDATE');
    expect(sql).not.toContain('activity_logs FOR DELETE');
    expect(sql).not.toMatch(/ON\s+public\.md_/i);
  });
});
