BEGIN;

CREATE OR REPLACE FUNCTION public.health_check()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT 'ok'::TEXT;
$$;

REVOKE ALL ON FUNCTION public.health_check()
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.health_check()
TO anon, authenticated;

COMMIT;