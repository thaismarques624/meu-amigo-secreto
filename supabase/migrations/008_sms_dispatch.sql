-- =====================================================
-- Migration 008: SMS Dispatch
-- Project: Meu Amigo Secreto
-- Purpose: Secure and transactional SMS processing
-- =====================================================

BEGIN;

-- =====================================================
-- 01. Extend draw results
-- =====================================================

ALTER TABLE public.draw_results

    ADD COLUMN sms_mode TEXT,

    ADD COLUMN attempt_count INTEGER
        NOT NULL DEFAULT 0,

    ADD COLUMN processing_token UUID,

    ADD COLUMN processing_started_at TIMESTAMPTZ,

    ADD COLUMN last_attempt_at TIMESTAMPTZ,

    ADD COLUMN last_error_code TEXT,

    ADD COLUMN updated_at TIMESTAMPTZ
        NOT NULL DEFAULT now();


-- Replace the existing SMS status constraint.

ALTER TABLE public.draw_results
    DROP CONSTRAINT results_sms_status_check;


ALTER TABLE public.draw_results
    ADD CONSTRAINT results_sms_status_check
    CHECK (
        sms_status IN (
            'pending',
            'processing',
            'simulated',
            'accepted',
            'queued',
            'sending',
            'sent',
            'delivered',
            'undelivered',
            'failed',
            'unknown'
        )
    );


-- Validate the SMS operation mode.

ALTER TABLE public.draw_results
    ADD CONSTRAINT results_sms_mode_check
    CHECK (
        sms_mode IS NULL
        OR sms_mode IN (
            'mock',
            'trial',
            'production'
        )
    );


-- Prevent negative attempt counts.

ALTER TABLE public.draw_results
    ADD CONSTRAINT results_attempt_count_check
    CHECK (attempt_count >= 0);


-- Ensure processing reservations are consistent.

ALTER TABLE public.draw_results
    ADD CONSTRAINT results_processing_check
    CHECK (
        (
            sms_status = 'processing'
            AND processing_token IS NOT NULL
            AND processing_started_at IS NOT NULL
            AND sms_mode IS NOT NULL
            AND attempt_count > 0
        )
        OR
        (
            sms_status <> 'processing'
            AND processing_token IS NULL
            AND processing_started_at IS NULL
        )
    );


-- Prevent simulated results from being
-- classified as real deliveries.

ALTER TABLE public.draw_results
    ADD CONSTRAINT results_simulation_check
    CHECK (
        sms_status <> 'simulated'
        OR sms_mode IS NOT DISTINCT FROM 'mock'
    );


-- Ensure provider identifiers are unique.

CREATE UNIQUE INDEX idx_draw_results_sms_provider
    ON public.draw_results (sms_provider_id)
    WHERE sms_provider_id IS NOT NULL;


-- =====================================================
-- 02. SMS attempt history
-- =====================================================

CREATE TABLE public.sms_attempts (

    id UUID PRIMARY KEY
        DEFAULT gen_random_uuid(),

    draw_result_id UUID NOT NULL
        REFERENCES public.draw_results(id)
        ON DELETE RESTRICT,

    attempt_number INTEGER NOT NULL,

    processing_token UUID NOT NULL UNIQUE,

    mode TEXT NOT NULL,

    status TEXT NOT NULL
        DEFAULT 'processing',

    provider_id TEXT,

    error_code TEXT,

    created_at TIMESTAMPTZ NOT NULL
        DEFAULT now(),

    finished_at TIMESTAMPTZ,


    CONSTRAINT sms_attempts_number_check
        CHECK (attempt_number > 0),


    CONSTRAINT sms_attempts_mode_check
        CHECK (
            mode IN (
                'mock',
                'trial',
                'production'
            )
        ),


    CONSTRAINT sms_attempts_status_check
        CHECK (
            status IN (
                'processing',
                'simulated',
                'accepted',
                'queued',
                'sending',
                'sent',
                'delivered',
                'undelivered',
                'failed',
                'unknown'
            )
        ),


    CONSTRAINT sms_attempts_unique_attempt
        UNIQUE (
            draw_result_id,
            attempt_number
        ),


    CONSTRAINT sms_attempts_finished_check
        CHECK (
            (
                status = 'processing'
                AND finished_at IS NULL
            )
            OR
            (
                status <> 'processing'
                AND finished_at IS NOT NULL
            )
        ),


    CONSTRAINT sms_attempts_simulation_check
        CHECK (
            status <> 'simulated'
            OR mode = 'mock'
        )

);

-- =====================================================
-- 03. Performance indexes
-- =====================================================

CREATE INDEX idx_draw_results_pending_sms
    ON public.draw_results (
        group_id,
        created_at,
        id
    )
    WHERE sms_status = 'pending';


CREATE INDEX idx_draw_results_processing_sms
    ON public.draw_results (
        processing_started_at
    )
    WHERE sms_status = 'processing';


CREATE UNIQUE INDEX idx_sms_attempts_provider
    ON public.sms_attempts (provider_id)
    WHERE provider_id IS NOT NULL;


-- =====================================================
-- 04. Security and permissions
-- =====================================================

ALTER TABLE public.sms_attempts
    ENABLE ROW LEVEL SECURITY;


REVOKE ALL PRIVILEGES
    ON TABLE public.sms_attempts
    FROM PUBLIC, anon, authenticated, service_role;


REVOKE ALL PRIVILEGES
    ON TABLE public.draw_results
    FROM PUBLIC, anon, authenticated, service_role;

-- =====================================================
-- 05. Atomic SMS batch reservation
-- =====================================================

CREATE OR REPLACE FUNCTION public.claim_sms_batch(
    p_group_id UUID,
    p_mode TEXT,
    p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
    result_id UUID,
    attempt_id UUID,
    claim_token UUID,
    attempt_number INTEGER,
    operation_mode TEXT,
    recipient_phone TEXT,
    recipient_name TEXT,
    secret_friend_name TEXT
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$

BEGIN

    -- Validate the requested operation mode.

    IF p_mode IS NULL
       OR p_mode NOT IN ('mock', 'production')
    THEN
        RAISE EXCEPTION 'invalid_dispatch_mode'
            USING ERRCODE = '22023';
    END IF;


    -- Limit the number of reserved messages.

    IF p_limit IS NULL
       OR p_limit < 1
       OR p_limit > 20
    THEN
        RAISE EXCEPTION 'invalid_batch_limit'
            USING ERRCODE = '22023';
    END IF;


    -- Validate group and draw state.

    IF NOT EXISTS (
        SELECT 1
        FROM public.groups AS g
        JOIN public.draws AS d
            ON d.group_id = g.id
        WHERE g.id = p_group_id
          AND g.status = 'drawn'
          AND d.status = 'completed'
    )
    THEN
        RAISE EXCEPTION 'group_not_ready'
            USING ERRCODE = '22023';
    END IF;


    -- Reserve pending messages atomically.

    RETURN QUERY

    WITH candidates AS (

        SELECT r.id

        FROM public.draw_results AS r

        WHERE r.group_id = p_group_id
          AND r.sms_status = 'pending'
          AND r.attempt_count = 0

        ORDER BY
            r.created_at,
            r.id

        LIMIT p_limit

        FOR UPDATE OF r SKIP LOCKED

    ),

    claimed AS (

        UPDATE public.draw_results AS r

        SET
            sms_status = 'processing',
            sms_mode = p_mode,
            attempt_count = r.attempt_count + 1,
            processing_token = gen_random_uuid(),
            processing_started_at = now(),
            last_attempt_at = now(),
            last_error_code = NULL,
            updated_at = now()

        FROM candidates AS c

        WHERE r.id = c.id

        RETURNING
            r.id,
            r.group_id,
            r.giver_id,
            r.receiver_id,
            r.attempt_count,
            r.processing_token,
            r.sms_mode

    ),

    attempts AS (

        INSERT INTO public.sms_attempts AS a (
            draw_result_id,
            attempt_number,
            processing_token,
            mode,
            status
        )

        SELECT
            c.id,
            c.attempt_count,
            c.processing_token,
            c.sms_mode,
            'processing'

        FROM claimed AS c

        RETURNING
            a.id,
            a.draw_result_id,
            a.processing_token

    )

    SELECT
        c.id,
        a.id,
        c.processing_token,
        c.attempt_count,
        c.sms_mode,
        giver.phone,
        giver.name,
        receiver.name

    FROM claimed AS c

    JOIN attempts AS a
        ON a.draw_result_id = c.id
       AND a.processing_token = c.processing_token

    JOIN public.participants AS giver
        ON giver.id = c.giver_id
       AND giver.group_id = c.group_id

    JOIN public.participants AS receiver
        ON receiver.id = c.receiver_id
       AND receiver.group_id = c.group_id;

END;

$function$;


-- Restrict execution to the backend.

REVOKE ALL ON FUNCTION public.claim_sms_batch(
    UUID,
    TEXT,
    INTEGER
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.claim_sms_batch(
    UUID,
    TEXT,
    INTEGER
)
TO service_role;


-- =====================================================
-- 06. Atomic SMS attempt completion
-- =====================================================

CREATE OR REPLACE FUNCTION public.finish_sms_attempt(
    p_result_id UUID,
    p_claim_token UUID,
    p_status TEXT,
    p_provider_id TEXT DEFAULT NULL,
    p_error_code TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE

    v_result public.draw_results%ROWTYPE;
    v_attempt public.sms_attempts%ROWTYPE;
    v_now TIMESTAMPTZ := clock_timestamp();
    v_provider_id TEXT;
    v_error_code TEXT;

BEGIN

    -- Validate required identifiers.

    IF p_result_id IS NULL
       OR p_claim_token IS NULL
    THEN
        RAISE EXCEPTION 'invalid_processing_identifiers'
            USING ERRCODE = '22023';
    END IF;


    -- Validate the requested final status.

    IF p_status IS NULL
       OR p_status NOT IN (
           'simulated',
           'accepted',
           'queued',
           'sending',
           'sent',
           'delivered',
           'undelivered',
           'failed',
           'unknown'
       )
    THEN
        RAISE EXCEPTION 'invalid_sms_status'
            USING ERRCODE = '22023';
    END IF;


    -- Normalize provider information.

    v_provider_id :=
        NULLIF(btrim(p_provider_id), '');

    v_error_code :=
        NULLIF(btrim(p_error_code), '');


    -- Lock the current draw result.

    SELECT r.*
    INTO v_result

    FROM public.draw_results AS r

    WHERE r.id = p_result_id

    FOR UPDATE;


    IF NOT FOUND THEN
        RAISE EXCEPTION 'sms_result_not_found';
    END IF;


    -- Locate the corresponding attempt.

    SELECT a.*
    INTO v_attempt

    FROM public.sms_attempts AS a

    WHERE a.draw_result_id = p_result_id
      AND a.processing_token = p_claim_token

    FOR UPDATE;


    IF NOT FOUND THEN
        RAISE EXCEPTION 'invalid_processing_token'
            USING ERRCODE = '42501';
    END IF;


    -- Allow identical completion requests
    -- without creating another attempt.

    IF v_attempt.status <> 'processing' THEN

        IF v_attempt.status = p_status
           AND v_attempt.provider_id
               IS NOT DISTINCT FROM v_provider_id
           AND v_attempt.error_code
               IS NOT DISTINCT FROM v_error_code
        THEN

            RETURN jsonb_build_object(
                'success', TRUE,
                'already_finished', TRUE,
                'result_id', p_result_id,
                'attempt_id', v_attempt.id,
                'status', v_attempt.status
            );

        END IF;

        RAISE EXCEPTION 'sms_attempt_already_finished';

    END IF;


    -- Validate the active reservation.

    IF v_result.sms_status <> 'processing'
       OR v_result.processing_token
          IS DISTINCT FROM p_claim_token
       OR v_result.attempt_count
          IS DISTINCT FROM v_attempt.attempt_number
       OR v_result.sms_mode
          IS DISTINCT FROM v_attempt.mode
    THEN
        RAISE EXCEPTION 'invalid_active_reservation';
    END IF;


    -- Enforce operation mode restrictions.

    IF v_attempt.mode = 'mock' THEN

        IF p_status NOT IN (
            'simulated',
            'failed',
            'unknown'
        )
        THEN
            RAISE EXCEPTION 'invalid_mock_status';
        END IF;


        IF p_status = 'simulated'
           AND (
               v_provider_id IS NULL
               OR v_provider_id !~ '^mock_'
           )
        THEN
            RAISE EXCEPTION 'invalid_mock_provider_id';
        END IF;


        IF p_status <> 'simulated'
           AND v_provider_id IS NOT NULL
        THEN
            RAISE EXCEPTION 'unexpected_mock_provider_id';
        END IF;

    ELSIF v_attempt.mode = 'production' THEN

        IF p_status = 'simulated' THEN
            RAISE EXCEPTION 'invalid_production_status';
        END IF;


        IF v_provider_id IS NOT NULL
           AND v_provider_id !~ '^SM[0-9a-fA-F]{32}$'
        THEN
            RAISE EXCEPTION 'invalid_twilio_message_sid';
        END IF;


        IF p_status IN (
            'accepted',
            'queued',
            'sending',
            'sent',
            'delivered',
            'undelivered'
        )
        AND v_provider_id IS NULL
        THEN
            RAISE EXCEPTION 'missing_twilio_message_sid';
        END IF;

    ELSE

        RAISE EXCEPTION 'invalid_dispatch_mode';

    END IF;


    -- Complete the attempt history.

    UPDATE public.sms_attempts

    SET
        status = p_status,
        provider_id = v_provider_id,
        error_code = v_error_code,
        finished_at = v_now

    WHERE id = v_attempt.id;


    -- Update the current dispatch state.

    UPDATE public.draw_results

    SET
        sms_status = p_status,
        sms_provider_id = v_provider_id,

        sent_at = CASE
            WHEN p_status IN ('sent', 'delivered')
                THEN COALESCE(sent_at, v_now)
            ELSE sent_at
        END,

        processing_token = NULL,
        processing_started_at = NULL,
        last_error_code = v_error_code,
        updated_at = v_now

    WHERE id = p_result_id;


    -- Return only operational information.

    RETURN jsonb_build_object(
        'success', TRUE,
        'already_finished', FALSE,
        'result_id', p_result_id,
        'attempt_id', v_attempt.id,
        'mode', v_attempt.mode,
        'status', p_status,
        'finished_at', v_now
    );

END;

$function$;


-- Restrict execution to the backend.

REVOKE ALL ON FUNCTION public.finish_sms_attempt(
    UUID,
    UUID,
    TEXT,
    TEXT,
    TEXT
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.finish_sms_attempt(
    UUID,
    UUID,
    TEXT,
    TEXT,
    TEXT
)
TO service_role;


-- =====================================================
-- 07. Recovery of interrupted SMS processing
-- =====================================================

CREATE OR REPLACE FUNCTION public.recover_stale_sms(
    p_timeout_minutes INTEGER DEFAULT 15,
    p_limit INTEGER DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE

    v_now TIMESTAMPTZ := clock_timestamp();
    v_cutoff TIMESTAMPTZ;

    v_recovered INTEGER := 0;
    v_updated_attempts INTEGER := 0;

    v_result RECORD;

BEGIN

    -- Validate recovery timeout.

    IF p_timeout_minutes IS NULL
       OR p_timeout_minutes < 5
       OR p_timeout_minutes > 1440
    THEN
        RAISE EXCEPTION 'invalid_recovery_timeout'
            USING ERRCODE = '22023';
    END IF;


    -- Validate recovery batch size.

    IF p_limit IS NULL
       OR p_limit < 1
       OR p_limit > 500
    THEN
        RAISE EXCEPTION 'invalid_recovery_limit'
            USING ERRCODE = '22023';
    END IF;


    -- Calculate expiration threshold.

    v_cutoff :=
        v_now - make_interval(
            mins => p_timeout_minutes
        );


    -- Lock expired reservations.
    -- Skip records currently locked by other transactions.

    FOR v_result IN

        SELECT
            r.id,
            r.processing_token,
            r.attempt_count,
            r.sms_mode

        FROM public.draw_results AS r

        WHERE r.sms_status = 'processing'
          AND r.processing_started_at <= v_cutoff

        ORDER BY
            r.processing_started_at,
            r.id

        LIMIT p_limit

        FOR UPDATE OF r SKIP LOCKED

    LOOP

        -- Close the corresponding attempt.
        -- Never assume that the message was not sent.

        UPDATE public.sms_attempts AS a

        SET
            status = 'unknown',
            error_code = 'PROCESSING_TIMEOUT',
            finished_at = v_now

        WHERE a.draw_result_id = v_result.id
          AND a.processing_token =
              v_result.processing_token
          AND a.attempt_number =
              v_result.attempt_count
          AND a.mode = v_result.sms_mode
          AND a.status = 'processing';


        GET DIAGNOSTICS
            v_updated_attempts = ROW_COUNT;


        -- Abort if the reservation history is inconsistent.

        IF v_updated_attempts <> 1 THEN

            RAISE EXCEPTION
                'inconsistent_sms_attempt_history';

        END IF;


        -- Close the active reservation.

        UPDATE public.draw_results AS r

        SET
            sms_status = 'unknown',
            processing_token = NULL,
            processing_started_at = NULL,
            last_error_code = 'PROCESSING_TIMEOUT',
            updated_at = v_now

        WHERE r.id = v_result.id;


        v_recovered := v_recovered + 1;

    END LOOP;


    -- Return operational information only.

    RETURN jsonb_build_object(
        'success', TRUE,
        'recovered_count', v_recovered,
        'timeout_minutes', p_timeout_minutes,
        'cutoff', v_cutoff,
        'executed_at', v_now
    );

END;

$function$;


-- Restrict recovery execution to the backend.

REVOKE ALL ON FUNCTION public.recover_stale_sms(
    INTEGER,
    INTEGER
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.recover_stale_sms(
    INTEGER,
    INTEGER
)
TO service_role;


-- =====================================================
-- 08. Secure administrative SMS summary
-- =====================================================

CREATE OR REPLACE FUNCTION public.get_group_sms_summary(
    p_group_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE

    v_user_id UUID;

    v_group_status TEXT;

    v_participants BIGINT := 0;
    v_total BIGINT := 0;

    v_pending BIGINT := 0;
    v_processing BIGINT := 0;
    v_simulated BIGINT := 0;

    v_accepted BIGINT := 0;
    v_queued BIGINT := 0;
    v_sending BIGINT := 0;
    v_sent BIGINT := 0;
    v_delivered BIGINT := 0;

    v_failed BIGINT := 0;
    v_undelivered BIGINT := 0;
    v_unknown BIGINT := 0;

    v_attempts BIGINT := 0;

    v_delivery_rate NUMERIC := 0;
    v_processing_rate NUMERIC := 0;

    v_last_update TIMESTAMPTZ;

BEGIN

    -- Require an authenticated user.

    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN

        RAISE EXCEPTION 'authentication_required'
            USING ERRCODE = '42501';

    END IF;


    -- Validate group ownership.

    SELECT g.status

    INTO v_group_status

    FROM public.groups AS g

    WHERE g.id = p_group_id
      AND g.owner_id = v_user_id;


    IF NOT FOUND THEN

        RAISE EXCEPTION 'group_access_denied'
            USING ERRCODE = '42501';

    END IF;


    -- Count registered participants.

    SELECT COUNT(*)

    INTO v_participants

    FROM public.participants AS p

    WHERE p.group_id = p_group_id;


    -- Aggregate SMS dispatch states.
    -- Never return individual draw assignments.

    SELECT

        COUNT(*),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'pending'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'processing'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'simulated'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'accepted'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'queued'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'sending'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'sent'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'delivered'
              AND r.sms_mode = 'production'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'failed'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'undelivered'
        ),

        COUNT(*) FILTER (
            WHERE r.sms_status = 'unknown'
        ),

        COALESCE(SUM(r.attempt_count), 0),

        MAX(r.updated_at)

    INTO

        v_total,
        v_pending,
        v_processing,
        v_simulated,
        v_accepted,
        v_queued,
        v_sending,
        v_sent,
        v_delivered,
        v_failed,
        v_undelivered,
        v_unknown,
        v_attempts,
        v_last_update

    FROM public.draw_results AS r

    WHERE r.group_id = p_group_id;


    -- Calculate delivery and processing rates.

    IF v_total > 0 THEN

        v_delivery_rate := ROUND(
            v_delivered::NUMERIC
            * 100 / v_total,
            2
        );

        v_processing_rate := ROUND(
            (
                v_total
                - v_pending
                - v_processing
            )::NUMERIC
            * 100 / v_total,
            2
        );

    END IF;


    -- Return aggregate operational information only.

    RETURN jsonb_build_object(

        'success', TRUE,

        'group_id', p_group_id,
        'group_status', v_group_status,

        'participants', v_participants,
        'total_results', v_total,
        'total_attempts', v_attempts,

        'pending', v_pending,
        'processing', v_processing,
        'simulated', v_simulated,

        'accepted', v_accepted,
        'queued', v_queued,
        'sending', v_sending,
        'sent', v_sent,
        'delivered', v_delivered,

        'failed', v_failed,
        'undelivered', v_undelivered,
        'unknown', v_unknown,

        'total_failures',
            v_failed + v_undelivered,

        'delivery_rate', v_delivery_rate,
        'processing_rate', v_processing_rate,

        'last_update', v_last_update

    );

END;

$function$;


-- Restrict administrative summary execution.

REVOKE ALL ON FUNCTION public.get_group_sms_summary(
    UUID
)
FROM PUBLIC, anon, authenticated, service_role;


GRANT EXECUTE ON FUNCTION public.get_group_sms_summary(
    UUID
)
TO authenticated;


-- =====================================================
-- 09. Security and integrity assertions
-- =====================================================

DO $validation$

DECLARE

    v_role TEXT;
    v_table TEXT;
    v_function TEXT;
    v_privilege TEXT;

BEGIN

    -- Validate protected tables.

    FOREACH v_table IN ARRAY ARRAY[
        'public.draw_results',
        'public.sms_attempts'
    ]

    LOOP

        -- Verify Row Level Security.

        IF NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_class AS c
            WHERE c.oid = v_table::regclass
              AND c.relrowsecurity = TRUE
        )
        THEN

            RAISE EXCEPTION
                'RLS is disabled on %', v_table;

        END IF;


        -- Prevent direct table access.

        FOREACH v_role IN ARRAY ARRAY[
            'anon',
            'authenticated',
            'service_role'
        ]

        LOOP

            FOREACH v_privilege IN ARRAY ARRAY[
                'SELECT',
                'INSERT',
                'UPDATE',
                'DELETE',
                'TRUNCATE',
                'REFERENCES',
                'TRIGGER'
            ]

            LOOP

                IF has_table_privilege(
                    v_role,
                    v_table,
                    v_privilege
                )
                THEN

                    RAISE EXCEPTION
                        'Unexpected privilege: % on % for %',
                        v_privilege,
                        v_table,
                        v_role;

                END IF;

            END LOOP;


            -- Check column-level privileges.

            FOREACH v_privilege IN ARRAY ARRAY[
                'SELECT',
                'INSERT',
                'UPDATE',
                'REFERENCES'
            ]

            LOOP

                IF has_any_column_privilege(
                    v_role,
                    v_table,
                    v_privilege
                )
                THEN

                    RAISE EXCEPTION
                        'Unexpected column privilege: % on % for %',
                        v_privilege,
                        v_table,
                        v_role;

                END IF;

            END LOOP;

        END LOOP;

    END LOOP;


    -- Validate backend-only functions.

    FOREACH v_function IN ARRAY ARRAY[
        'public.claim_sms_batch(uuid,text,integer)',
        'public.finish_sms_attempt(uuid,uuid,text,text,text)',
        'public.recover_stale_sms(integer,integer)'
    ]

    LOOP

        IF has_function_privilege(
            'anon',
            v_function,
            'EXECUTE'
        )
        OR has_function_privilege(
            'authenticated',
            v_function,
            'EXECUTE'
        )
        THEN

            RAISE EXCEPTION
                'Unauthorized function access: %',
                v_function;

        END IF;


        IF NOT has_function_privilege(
            'service_role',
            v_function,
            'EXECUTE'
        )
        THEN

            RAISE EXCEPTION
                'Missing backend permission: %',
                v_function;

        END IF;

    END LOOP;


    -- Validate administrative summary permissions.

    IF NOT has_function_privilege(
        'authenticated',
        'public.get_group_sms_summary(uuid)',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'Missing administrative summary permission';

    END IF;


    IF has_function_privilege(
        'anon',
        'public.get_group_sms_summary(uuid)',
        'EXECUTE'
    )
    OR has_function_privilege(
        'service_role',
        'public.get_group_sms_summary(uuid)',
        'EXECUTE'
    )
    THEN

        RAISE EXCEPTION
            'Unexpected administrative summary permission';

    END IF;


    -- Validate function security configuration.

    FOREACH v_function IN ARRAY ARRAY[
        'public.claim_sms_batch(uuid,text,integer)',
        'public.finish_sms_attempt(uuid,uuid,text,text,text)',
        'public.recover_stale_sms(integer,integer)',
        'public.get_group_sms_summary(uuid)'
    ]

    LOOP

        IF NOT EXISTS (
            SELECT 1
            FROM pg_catalog.pg_proc AS p
            WHERE p.oid = v_function::regprocedure
              AND p.prosecdef = TRUE
              AND 'search_path=""' = ANY(p.proconfig)
        )
        THEN

            RAISE EXCEPTION
                'Invalid function security configuration: %',
                v_function;

        END IF;

    END LOOP;


    RAISE NOTICE
        'Migration 008 security assertions: PASSED';

END;

$validation$;


-- =====================================================
-- 10. Commit migration
-- =====================================================

COMMIT;

-- Migration 008 completed.