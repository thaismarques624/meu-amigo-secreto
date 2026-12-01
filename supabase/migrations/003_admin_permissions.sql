-- Migration 003: Admin read permissions

BEGIN;

GRANT USAGE ON SCHEMA public
TO authenticated;

GRANT SELECT ON public.groups
TO authenticated;

GRANT SELECT ON public.participants
TO authenticated;

GRANT SELECT ON public.draws
TO authenticated;

REVOKE ALL ON public.draw_results
FROM anon, authenticated;

COMMIT;