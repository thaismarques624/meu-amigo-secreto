
BEGIN;

-- =====================================================
-- 1. HARDENING: PRINCIPLE OF LEAST PRIVILEGE
-- =====================================================

REVOKE TRUNCATE, TRIGGER, REFERENCES
ON TABLE
    public.groups,
    public.participants,
    public.draws,
    public.draw_results
FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL
ON TABLE public.draw_results
FROM PUBLIC, anon, authenticated;

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.draws
FROM PUBLIC, anon, authenticated;

REVOKE UPDATE, DELETE
ON TABLE public.groups
FROM PUBLIC, anon, authenticated;

-- Prevent creation of groups with a forged status.

DROP POLICY IF EXISTS groups_insert_draft_only
ON public.groups;

CREATE POLICY groups_insert_draft_only
ON public.groups
AS RESTRICTIVE
FOR INSERT
TO authenticated
WITH CHECK (
    status = 'draft'
    AND owner_id = (SELECT auth.uid())
);

-- =====================================================
-- 2. TRANSACTIONAL DRAW ENGINE
-- =====================================================

CREATE OR REPLACE FUNCTION public.perform_draw(
    p_group_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE
    v_user_id UUID;
    v_group_status TEXT;
    v_group_owner UUID;

    v_draw_id UUID;

    v_givers UUID[];
    v_receivers UUID[];

    v_total INTEGER;
    v_inserted INTEGER;
    v_attempts INTEGER := 0;

BEGIN

    -- -------------------------------------------------
    -- 2.1 Authentication
    -- -------------------------------------------------

    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'authentication_required'
            USING ERRCODE = '42501';
    END IF;

    -- -------------------------------------------------
    -- 2.2 Authorization and concurrency control
    -- -------------------------------------------------

    SELECT
        g.status,
        g.owner_id
    INTO
        v_group_status,
        v_group_owner
    FROM public.groups AS g
    WHERE g.id = p_group_id
      AND g.owner_id = v_user_id
    FOR NO KEY UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'group_access_denied'
            USING ERRCODE = '42501';
    END IF;

    -- -------------------------------------------------
    -- 2.3 Prevent repeated draws
    -- -------------------------------------------------

    IF v_group_status IS DISTINCT FROM 'draft' THEN
        RAISE EXCEPTION 'group_already_drawn';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.draws AS d
        WHERE d.group_id = p_group_id
    ) THEN
        RAISE EXCEPTION 'draw_already_exists';
    END IF;

    -- -------------------------------------------------
    -- 2.4 Load participants
    -- -------------------------------------------------

    SELECT
        array_agg(p.id ORDER BY p.id)
    INTO v_givers
    FROM public.participants AS p
    WHERE p.group_id = p_group_id;

    v_total := COALESCE(
        cardinality(v_givers),
        0
    );

    IF v_total < 3 THEN
        RAISE EXCEPTION 'insufficient_participants';
    END IF;

    -- -------------------------------------------------
    -- 2.5 Generate a valid derangement
    -- -------------------------------------------------

    LOOP

        v_attempts := v_attempts + 1;

        IF v_attempts > 100 THEN
            RAISE EXCEPTION 'draw_generation_failed';
        END IF;

        SELECT array_agg(
            participant_id
            ORDER BY pg_catalog.random()
        )
        INTO v_receivers
        FROM pg_catalog.unnest(v_givers)
            AS p(participant_id);

        EXIT WHEN NOT EXISTS (
            SELECT 1
            FROM pg_catalog.generate_subscripts(
                v_givers, 1
            ) AS s(i)
            WHERE v_givers[s.i] = v_receivers[s.i]
        );

    END LOOP;

    -- -------------------------------------------------
    -- 2.6 Register draw execution
    -- -------------------------------------------------

    INSERT INTO public.draws (
        group_id,
        status
    )
    VALUES (
        p_group_id,
        'processing'
    )
    RETURNING id INTO v_draw_id;

    -- -------------------------------------------------
    -- 2.7 Persist individual results
    -- -------------------------------------------------

    INSERT INTO public.draw_results (
        group_id,
        draw_id,
        giver_id,
        receiver_id,
        sms_status
    )
    SELECT
        p_group_id,
        v_draw_id,
        v_givers[s.i],
        v_receivers[s.i],
        'pending'
    FROM pg_catalog.generate_subscripts(
        v_givers, 1
    ) AS s(i);

    GET DIAGNOSTICS v_inserted = ROW_COUNT;

    IF v_inserted <> v_total THEN
        RAISE EXCEPTION 'incomplete_draw';
    END IF;

    -- -------------------------------------------------
    -- 2.8 Complete draw execution
    -- -------------------------------------------------

    UPDATE public.draws
    SET status = 'completed'
    WHERE id = v_draw_id;

    UPDATE public.groups
    SET status = 'drawn'
    WHERE id = p_group_id;

    -- -------------------------------------------------
    -- 2.9 Return safe metadata only
    -- -------------------------------------------------

    RETURN jsonb_build_object(
        'success', TRUE,
        'draw_id', v_draw_id,
        'group_id', p_group_id,
        'participant_count', v_total,
        'status', 'drawn'
    );

END;

$function$;

-- =====================================================
-- 3. RPC ACCESS CONTROL
-- =====================================================

REVOKE ALL
ON FUNCTION public.perform_draw(UUID)
FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE
ON FUNCTION public.perform_draw(UUID)
TO authenticated;

COMMIT;
