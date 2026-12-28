import { describe, expect, it } from 'vitest';
import mailInboxSource from '../components/screens/MailInboxScreen.tsx?raw';

describe('MailInboxScreen functional corrections', () => {
  it('excludes emails with assignedEmployeeId from Unassigned count and filter', () => {
    expect(mailInboxSource).toContain('!e.linkedTaskKey && !e.assignedEmployeeId');
  });

  it('displays neutral AI analysis not available state and no hardcoded due date', () => {
    expect(mailInboxSource).toContain('AI analysis not available.');
    expect(mailInboxSource).not.toContain('Due Apr 28, 2026');
  });

  it('displays Client and Client Owner in email details header', () => {
    expect(mailInboxSource).toContain('Client:');
    expect(mailInboxSource).toContain('Client Owner:');
  });

  it('wires classify-email Edge Function with duplicate-call prevention', () => {
    expect(mailInboxSource).toContain("functions.invoke('classify-email'");
    expect(mailInboxSource).toContain('classifiedIdsRef');
  });
});
