-- ==========================================
-- Meu Amigo Secreto
-- Migration 001: Initial database schema
-- ==========================================

BEGIN;

CREATE TABLE public.groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    owner_id UUID NOT NULL
        REFERENCES auth.users(id)
        ON DELETE RESTRICT,

    name TEXT NOT NULL,

    status TEXT NOT NULL DEFAULT 'draft',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT groups_name_check
        CHECK (CHAR_LENGTH(TRIM(name)) >= 3),

    CONSTRAINT groups_status_check
        CHECK (status IN ('draft', 'drawn', 'completed'))
);

CREATE TABLE public.participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    group_id UUID NOT NULL
        REFERENCES public.groups(id)
        ON DELETE CASCADE,

    name TEXT NOT NULL,

    phone TEXT NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT participants_name_check
        CHECK (CHAR_LENGTH(TRIM(name)) >= 2),

    CONSTRAINT participants_phone_check
        CHECK (phone ~ '^\+55[1-9][0-9]9[0-9]{8}$'),

    CONSTRAINT participants_unique_phone
        UNIQUE (group_id, phone),

    CONSTRAINT participants_group_id_unique
        UNIQUE (group_id, id)
);

CREATE TABLE public.draws (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    group_id UUID NOT NULL
        REFERENCES public.groups(id)
        ON DELETE RESTRICT,

    status TEXT NOT NULL DEFAULT 'pending',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT draws_status_check
        CHECK (status IN (
            'pending',
            'processing',
            'completed',
            'failed'
        )),

    CONSTRAINT draws_unique_group
        UNIQUE (group_id),

    CONSTRAINT draws_group_id_unique
        UNIQUE (group_id, id)
);

CREATE TABLE public.draw_results (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    group_id UUID NOT NULL,

    draw_id UUID NOT NULL,

    giver_id UUID NOT NULL,

    receiver_id UUID NOT NULL,

    sms_status TEXT NOT NULL DEFAULT 'pending',

    sms_provider_id TEXT,

    sent_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT results_draw_fk
        FOREIGN KEY (group_id, draw_id)
        REFERENCES public.draws(group_id, id),

    CONSTRAINT results_giver_fk
        FOREIGN KEY (group_id, giver_id)
        REFERENCES public.participants(group_id, id),

    CONSTRAINT results_receiver_fk
        FOREIGN KEY (group_id, receiver_id)
        REFERENCES public.participants(group_id, id),

    CONSTRAINT results_no_self_draw
        CHECK (giver_id <> receiver_id),

    CONSTRAINT results_unique_giver
        UNIQUE (draw_id, giver_id),

    CONSTRAINT results_unique_receiver
        UNIQUE (draw_id, receiver_id),

    CONSTRAINT results_sms_status_check
        CHECK (sms_status IN (
            'pending',
            'processing',
            'sent',
            'delivered',
            'failed'
        ))
);

ALTER TABLE public.groups
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.participants
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.draws
    ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.draw_results
    ENABLE ROW LEVEL SECURITY;

CREATE POLICY groups_owner_select
ON public.groups
FOR SELECT
TO authenticated
USING (owner_id = (SELECT auth.uid()));


CREATE POLICY participants_owner_select
ON public.participants
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.groups g
        WHERE g.id = participants.group_id
          AND g.owner_id = (SELECT auth.uid())
    )
);


CREATE POLICY draws_owner_select
ON public.draws
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1
        FROM public.groups g
        WHERE g.id = draws.group_id
          AND g.owner_id = (SELECT auth.uid())
    )
);

REVOKE ALL ON public.draw_results
FROM anon, authenticated;

CREATE INDEX idx_groups_owner
ON public.groups(owner_id);

COMMIT;
