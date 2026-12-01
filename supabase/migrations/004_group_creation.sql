BEGIN;

GRANT INSERT ON public.groups
TO authenticated;

CREATE POLICY groups_owner_insert
ON public.groups
FOR INSERT
TO authenticated
WITH CHECK (
    owner_id = (SELECT auth.uid())
    AND status = 'draft'
);

COMMIT;