
BEGIN;

-- Participant write permissions

GRANT INSERT, UPDATE, DELETE
ON public.participants
TO authenticated;

-- Insert participants

CREATE POLICY participants_owner_insert
ON public.participants
FOR INSERT
TO authenticated
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.groups AS g
        WHERE g.id = participants.group_id
          AND g.owner_id = (SELECT auth.uid())
          AND g.status = 'draft'
    )
);

-- Update participants

CREATE POLICY participants_owner_update
ON public.participants
FOR UPDATE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.groups AS g
        WHERE g.id = participants.group_id
          AND g.owner_id = (SELECT auth.uid())
          AND g.status = 'draft'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1
        FROM public.groups AS g
        WHERE g.id = participants.group_id
          AND g.owner_id = (SELECT auth.uid())
          AND g.status = 'draft'
    )
);

-- Delete participants

CREATE POLICY participants_owner_delete
ON public.participants
FOR DELETE
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.groups AS g
        WHERE g.id = participants.group_id
          AND g.owner_id = (SELECT auth.uid())
          AND g.status = 'draft'
    )
);

-- Restrict writable columns

REVOKE INSERT, UPDATE
ON public.participants
FROM authenticated;

GRANT INSERT (group_id, name, phone)
ON public.participants
TO authenticated;

GRANT UPDATE (name, phone)
ON public.participants
TO authenticated;

-- Protect participant changes during a draw

CREATE OR REPLACE FUNCTION public.guard_participant_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    target_group_id UUID;
    current_status TEXT;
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

    SELECT status
    INTO current_status
    FROM public.groups
    WHERE id = target_group_id
    FOR SHARE;

    IF current_status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'Participant changes are not allowed';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

-- Allow the row lock without granting general group updates.
-- RLS continues to block updates because no UPDATE policy exists.

GRANT UPDATE (status)
ON public.groups
TO authenticated;

CREATE TRIGGER trg_guard_participant_changes
BEFORE INSERT OR UPDATE OR DELETE
ON public.participants
FOR EACH ROW
EXECUTE FUNCTION public.guard_participant_changes();

COMMIT;
