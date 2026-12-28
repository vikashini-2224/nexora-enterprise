-- Nexora Enterprise – Migration 010: Client Name & Company Name Support
-- Additive, idempotent migration. Preserves existing client UUIDs, employee assignments, and email mappings.

BEGIN;

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS client_type text NOT NULL DEFAULT 'Business'
    CHECK (client_type IN ('Individual', 'Business'));

ALTER TABLE public.clients
  ADD COLUMN IF NOT EXISTS company_name text;

UPDATE public.clients SET company_name = 'RK Enterprises',         client_type = 'Business' WHERE client_code = 'CL001';
UPDATE public.clients SET company_name = 'Sri Lakshmi Textiles',   client_type = 'Business' WHERE client_code = 'CL002';
UPDATE public.clients SET company_name = 'SB Engineering',         client_type = 'Business' WHERE client_code = 'CL003';
UPDATE public.clients SET company_name = 'Meena Retail Solutions', client_type = 'Business' WHERE client_code = 'CL004';
UPDATE public.clients SET company_name = 'VA Technologies',        client_type = 'Business' WHERE client_code = 'CL005';
UPDATE public.clients SET company_name = 'Greenfield Exports',     client_type = 'Business' WHERE client_code = 'CL006';
UPDATE public.clients SET company_name = 'Kavitha Healthcare',     client_type = 'Business' WHERE client_code = 'CL007';
UPDATE public.clients SET company_name = 'SK Logistics',           client_type = 'Business' WHERE client_code = 'CL008';
UPDATE public.clients SET company_name = 'PR Infrastructure',      client_type = 'Business' WHERE client_code = 'CL009';
UPDATE public.clients SET company_name = 'Anitha Food Products',   client_type = 'Business' WHERE client_code = 'CL010';

COMMIT;
