
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_participant_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    target_group_id UUID;
    current_status TEXT;
    current_owner UUID;
BEGIN
    IF TG_OP = 'DELETE' THEN
        target_group_id := OLD.group_id;
    ELSE
        target_group_id := NEW.group_id;
    END IF;

    IF TG_OP = 'UPDATE' THEN
        IF NEW.group_id IS DISTINCT FROM OLD.group_id THEN
            RAISE EXCEPTION 'Participant group cannot be changed';
        END IF;
    END IF;

    SELECT g.status, g.owner_id
    INTO current_status, current_owner
    FROM public.groups AS g
    WHERE g.id = target_group_id
    FOR SHARE;

    IF auth.uid() IS NULL
       OR current_owner IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Access denied'
            USING ERRCODE = '42501';
    END IF;

    IF current_status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'Participant changes are not allowed'
            USING ERRCODE = '23514';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

REVOKE ALL
ON FUNCTION public.guard_participant_changes()
FROM PUBLIC, anon, authenticated;

REVOKE UPDATE (status)
ON public.groups
FROM authenticated;

COMMIT;
