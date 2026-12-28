-- 014_draft_approval_hardening.sql
-- Column-level privileges, hardened approval invalidation triggers, and secure approve_email_draft RPC.
-- LOCAL MIGRATION PROPOSAL ONLY — Do not apply remotely without explicit approval.
-- Does not modify any Accordee CRM (md_*) or unrelated tables.

BEGIN;

-- 1. Enforce explicit column-level UPDATE privileges for authenticated clients.
--    Clients may edit draft content only; status, request_id, thread_id,
--    approved_by, approved_at, sent_at, provider_message_id, and error_message cannot be updated directly.
REVOKE UPDATE ON public.email_drafts FROM authenticated;
GRANT UPDATE (draft_type, recipient_email, subject, body) ON public.email_drafts TO authenticated;

-- 1b. Minimum necessary read grant for service_role so send-gmail-reply and reconciliation
--     can read persisted draft-to-document attachments (no INSERT/UPDATE/DELETE granted).
GRANT SELECT ON public.email_draft_attachments TO service_role;

-- 2. Harden INSERT policy: authenticated clients may only create Draft rows with null approval/send fields.
DROP POLICY IF EXISTS "email_drafts_insert_staff" ON public.email_drafts;
CREATE POLICY "email_drafts_insert_staff"
  ON public.email_drafts FOR INSERT TO authenticated
  WITH CHECK (
    public.current_employee_role() IN ('Manager', 'Employee')
    AND status = 'Draft'
    AND approved_by IS NULL
    AND approved_at IS NULL
    AND sent_at IS NULL
    AND provider_message_id IS NULL
    AND error_message IS NULL
  );

-- 3. Trigger enforces Sent immutability, request_id/thread_id integrity, sending-lock protection,
--    and automatic approval invalidation on content edits (no current_user/session_user bypass).
CREATE OR REPLACE FUNCTION public.invalidate_email_draft_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_content_changed boolean :=
    NEW.recipient_email IS DISTINCT FROM OLD.recipient_email
    OR NEW.subject IS DISTINCT FROM OLD.subject
    OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.draft_type IS DISTINCT FROM OLD.draft_type;
BEGIN
  -- Sent drafts are strictly immutable
  IF OLD.status = 'Sent' OR OLD.sent_at IS NOT NULL THEN
    RAISE EXCEPTION 'Sent email drafts cannot be modified.' USING ERRCODE = '42501';
  END IF;

  -- Prevent changing request_id or thread_id after creation
  IF NEW.request_id IS DISTINCT FROM OLD.request_id OR NEW.thread_id IS DISTINCT FROM OLD.thread_id THEN
    RAISE EXCEPTION 'request_id and thread_id cannot be modified on an existing draft.' USING ERRCODE = '42501';
  END IF;

  -- Block content edits while a send claim or uncertain delivery reconciliation is active
  IF v_content_changed AND (
    COALESCE(OLD.error_message, '') LIKE 'SENDING_CLAIM:%'
    OR COALESCE(OLD.error_message, '') LIKE 'UNCERTAIN_DELIVERY:%'
  ) THEN
    RAISE EXCEPTION 'Draft is currently locked for sending or reconciliation.' USING ERRCODE = '42501';
  END IF;

  -- Invalidate approval whenever recipient, subject, body, or draft_type changes
  IF v_content_changed AND OLD.status = 'Approved' THEN
    NEW.status := 'Draft';
    NEW.approved_by := NULL;
    NEW.approved_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invalidate_email_draft_approval ON public.email_drafts;
CREATE TRIGGER trg_invalidate_email_draft_approval
  BEFORE UPDATE ON public.email_drafts
  FOR EACH ROW
  EXECUTE FUNCTION public.invalidate_email_draft_approval();

-- 4. Protect Sent / claimed draft attachments from modification
CREATE OR REPLACE FUNCTION public.invalidate_draft_approval_on_attachment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_draft_id uuid;
  v_draft public.email_drafts;
BEGIN
  v_draft_id := COALESCE(NEW.draft_id, OLD.draft_id);

  SELECT * INTO v_draft
  FROM public.email_drafts
  WHERE id = v_draft_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent draft not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_draft.status = 'Sent' OR v_draft.sent_at IS NOT NULL THEN
    RAISE EXCEPTION 'Attachments on Sent drafts cannot be modified.' USING ERRCODE = '42501';
  END IF;

  IF COALESCE(v_draft.error_message, '') LIKE 'SENDING_CLAIM:%'
     OR COALESCE(v_draft.error_message, '') LIKE 'UNCERTAIN_DELIVERY:%' THEN
    RAISE EXCEPTION 'Attachments cannot be modified while sending is in progress.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.email_drafts
  SET status = 'Draft',
      approved_by = NULL,
      approved_at = NULL
  WHERE id = v_draft_id
    AND status = 'Approved';

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_invalidate_draft_approval_on_attachment ON public.email_draft_attachments;
CREATE TRIGGER trg_invalidate_draft_approval_on_attachment
  AFTER INSERT OR DELETE ON public.email_draft_attachments
  FOR EACH ROW
  EXECUTE FUNCTION public.invalidate_draft_approval_on_attachment();

-- 5. Hardened server-side approval RPC
CREATE OR REPLACE FUNCTION public.approve_email_draft(p_draft_id uuid)
RETURNS public.email_drafts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_emp public.employees;
  v_draft public.email_drafts;
  v_req public.requests;
  v_recipient_ok boolean := false;
  v_att_count integer := 0;
  v_invalid_att_count integer := 0;
BEGIN
  -- 5a. Validate active authenticated employee
  SELECT * INTO v_emp
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.status = 'Active'
    AND e.role IN ('Manager', 'Employee')
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Forbidden: active Manager or Employee required.' USING ERRCODE = '42501';
  END IF;

  -- 5b. Lock draft row for concurrency safety
  SELECT * INTO v_draft
  FROM public.email_drafts
  WHERE id = p_draft_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Draft not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_draft.status = 'Sent' OR v_draft.sent_at IS NOT NULL THEN
    RAISE EXCEPTION 'Sent drafts cannot be re-approved.' USING ERRCODE = '22023';
  END IF;

  IF COALESCE(v_draft.error_message, '') LIKE 'SENDING_CLAIM:%'
     OR COALESCE(v_draft.error_message, '') LIKE 'UNCERTAIN_DELIVERY:%' THEN
    RAISE EXCEPTION 'Draft is locked for sending or reconciliation.' USING ERRCODE = '22023';
  END IF;

  -- 5c. Validate request_id and thread_id consistency
  SELECT * INTO v_req
  FROM public.requests r
  WHERE r.id = v_draft.request_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked request not found.' USING ERRCODE = 'P0002';
  END IF;

  IF v_req.thread_id IS DISTINCT FROM v_draft.thread_id THEN
    RAISE EXCEPTION 'Draft thread_id does not match linked request thread_id.' USING ERRCODE = '22023';
  END IF;

  -- 5d. Validate role-based request access
  IF v_emp.role <> 'Manager' AND v_req.owner_id IS NOT NULL AND v_req.owner_id <> v_emp.id THEN
    RAISE EXCEPTION 'Forbidden: employees may only approve drafts for their assigned requests.' USING ERRCODE = '42501';
  END IF;

  -- 5e. Validate required text fields
  IF btrim(COALESCE(v_draft.recipient_email, '')) = ''
     OR btrim(COALESCE(v_draft.subject, '')) = ''
     OR btrim(COALESCE(v_draft.body, '')) = '' THEN
    RAISE EXCEPTION 'Recipient, subject, and body are required before approval.' USING ERRCODE = '22023';
  END IF;

  -- 5f. Validate recipient matches inbound thread sender or verified client_emails
  SELECT EXISTS (
    SELECT 1 FROM public.email_messages m
    WHERE m.thread_id = v_draft.thread_id
      AND m.direction = 'inbound'
      AND lower(btrim(m.sender_email)) = lower(btrim(v_draft.recipient_email))
  ) OR EXISTS (
    SELECT 1 FROM public.client_emails ce
    WHERE ce.client_id = v_req.client_id
      AND lower(btrim(ce.email)) = lower(btrim(v_draft.recipient_email))
  ) INTO v_recipient_ok;

  IF NOT v_recipient_ok THEN
    RAISE EXCEPTION 'Recipient email does not match the inbound thread or verified client emails.' USING ERRCODE = '22023';
  END IF;

  -- 5g. Validate explicitly selected attachments
  SELECT
    COUNT(*),
    COUNT(*) FILTER (
      WHERE doc.id IS NULL
         OR doc.client_id IS DISTINCT FROM v_req.client_id
         OR doc.status <> 'Approved'
         OR doc.storage_provider <> 'gdrive'
         OR doc.storage_path IS NULL
         OR doc.storage_path LIKE 'demo-placeholder%'
    )
  INTO v_att_count, v_invalid_att_count
  FROM public.email_draft_attachments a
  LEFT JOIN public.documents doc ON doc.id = a.document_id
  WHERE a.draft_id = v_draft.id;

  IF v_invalid_att_count > 0 THEN
    RAISE EXCEPTION 'One or more attached documents are invalid, unapproved, demo-placeholder, or belong to another client.' USING ERRCODE = '42501';
  END IF;

  IF v_draft.draft_type = 'document_reply' AND v_att_count = 0 THEN
    RAISE EXCEPTION 'document_reply drafts require at least one approved Google Drive PDF attachment.' USING ERRCODE = '22023';
  END IF;

  -- 5h. Stamp approval via server identity & timestamp
  PERFORM set_config('app.in_approve_email_draft', 'true', true);

  UPDATE public.email_drafts
  SET status = 'Approved',
      approved_by = v_emp.id,
      approved_at = now(),
      error_message = NULL
  WHERE id = p_draft_id
  RETURNING * INTO v_draft;

  RETURN v_draft;
END;
$$;

REVOKE ALL ON FUNCTION public.approve_email_draft(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.approve_email_draft(uuid) TO authenticated;

COMMIT;
