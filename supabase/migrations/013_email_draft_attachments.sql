-- 013_email_draft_attachments.sql
-- Draft-level PDF attachment mapping, approval invalidation triggers, and server-side approval RPC.
-- LOCAL MIGRATION PROPOSAL ONLY — Do not apply remotely until reviewed and approved.
-- Does not touch any Accordee CRM (md_*) or unrelated tables.

BEGIN;

-- 1. Draft-to-document join table (persists selected PDFs per specific draft, not all request docs)
CREATE TABLE IF NOT EXISTS public.email_draft_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  draft_id uuid NOT NULL REFERENCES public.email_drafts(id) ON DELETE CASCADE,
  document_id uuid NOT NULL REFERENCES public.documents(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (draft_id, document_id)
);

CREATE INDEX IF NOT EXISTS idx_email_draft_attachments_draft
  ON public.email_draft_attachments (draft_id);

CREATE INDEX IF NOT EXISTS idx_email_draft_attachments_document
  ON public.email_draft_attachments (document_id);

-- 2. Minimal authenticated grants (preserving RLS)
GRANT SELECT, INSERT, UPDATE ON public.email_drafts TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.email_draft_attachments TO authenticated;

-- 3. RLS policies for email_draft_attachments
ALTER TABLE public.email_draft_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "email_draft_attachments_select_staff" ON public.email_draft_attachments;
CREATE POLICY "email_draft_attachments_select_staff"
  ON public.email_draft_attachments FOR SELECT TO authenticated
  USING (public.current_employee_role() IN ('Manager', 'Employee'));

DROP POLICY IF EXISTS "email_draft_attachments_insert_staff" ON public.email_draft_attachments;
CREATE POLICY "email_draft_attachments_insert_staff"
  ON public.email_draft_attachments FOR INSERT TO authenticated
  WITH CHECK (
    public.current_employee_role() IN ('Manager', 'Employee')
    AND EXISTS (
      SELECT 1
      FROM public.email_drafts d
      JOIN public.requests r ON r.id = d.request_id
      JOIN public.documents doc ON doc.id = email_draft_attachments.document_id
      WHERE d.id = email_draft_attachments.draft_id
        AND d.status <> 'Sent'
        AND d.sent_at IS NULL
        AND doc.client_id = r.client_id
        AND doc.status = 'Approved'
        AND doc.storage_provider = 'gdrive'
        AND doc.storage_path IS NOT NULL
        AND doc.storage_path NOT LIKE 'demo-placeholder%'
    )
  );

DROP POLICY IF EXISTS "email_draft_attachments_delete_staff" ON public.email_draft_attachments;
CREATE POLICY "email_draft_attachments_delete_staff"
  ON public.email_draft_attachments FOR DELETE TO authenticated
  USING (
    public.current_employee_role() IN ('Manager', 'Employee')
    AND EXISTS (
      SELECT 1
      FROM public.email_drafts d
      WHERE d.id = email_draft_attachments.draft_id
        AND d.status <> 'Sent'
        AND d.sent_at IS NULL
    )
  );

-- 4. Automatically invalidate approval when draft content changes
CREATE OR REPLACE FUNCTION public.invalidate_email_draft_approval()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.status = 'Sent' THEN
    RAISE EXCEPTION 'Sent email drafts cannot be modified.';
  END IF;

  IF (
    NEW.recipient_email IS DISTINCT FROM OLD.recipient_email
    OR NEW.subject IS DISTINCT FROM OLD.subject
    OR NEW.body IS DISTINCT FROM OLD.body
    OR NEW.draft_type IS DISTINCT FROM OLD.draft_type
  ) AND OLD.status = 'Approved' THEN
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

-- 5. Automatically invalidate approval when draft attachments are added or removed
CREATE OR REPLACE FUNCTION public.invalidate_draft_approval_on_attachment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_draft_id uuid;
BEGIN
  v_draft_id := COALESCE(NEW.draft_id, OLD.draft_id);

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

-- 6. Server-side approval RPC (records authenticated employee UUID and server timestamp)
CREATE OR REPLACE FUNCTION public.approve_email_draft(p_draft_id uuid)
RETURNS public.email_drafts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_emp_id uuid;
  v_draft public.email_drafts;
BEGIN
  SELECT e.id INTO v_emp_id
  FROM public.employees e
  WHERE e.auth_user_id = auth.uid()
    AND e.status = 'Active'
    AND e.role IN ('Manager', 'Employee')
  LIMIT 1;

  IF v_emp_id IS NULL THEN
    RAISE EXCEPTION 'Forbidden: active Manager or Employee required.' USING ERRCODE = '42501';
  END IF;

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

  IF btrim(COALESCE(v_draft.recipient_email, '')) = ''
     OR btrim(COALESCE(v_draft.subject, '')) = ''
     OR btrim(COALESCE(v_draft.body, '')) = '' THEN
    RAISE EXCEPTION 'Recipient, subject, and body are required before approval.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.email_drafts
  SET status = 'Approved',
      approved_by = v_emp_id,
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
