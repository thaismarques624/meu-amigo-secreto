 import Link from "next/link";
import { redirect } from "next/navigation";

import {
  Gift,
  ArrowLeft,
  Users,
  LockKeyhole,
  LogOut,
  CheckCircle2,
} from "lucide-react";

import { createClient } from "@/lib/supabase/server";

import {
  getSmsGroupSummary,
  type SmsGroupSummary,
} from "@/lib/sms/summary";

import { signOut } from "../../dashboard/actions";

import ParticipantForm from "./participant-form";
import ParticipantCard from "./participant-card";
import DrawForm from "./draw-form";
import SmsSummary from "./sms-summary";
import SmsResumeForm from "./sms-resume-form";

type PageProps = {
  params: Promise<{
    id: string;
  }>;

  searchParams: Promise<{
    success?: string;
    error?: string;
  }>;
};

const successMessages: Record<string, string> = {
  added: "Participante cadastrado com sucesso.",

  updated: "Participante atualizado com sucesso.",

  deleted: "Participante excluído com sucesso.",

  draw_completed: "Sorteio realizado com sucesso!",

  draw_sms_processed:
    "Sorteio realizado e processamento das mensagens concluído. Consulte os indicadores.",

  draw_sms_partial:
    "Sorteio realizado. Ainda existem mensagens aguardando processamento ou finalização.",

  draw_sms_interrupted:
    "Sorteio realizado com sucesso, mas o processamento das mensagens foi interrompido. Consulte os indicadores.",

  sms_processed:
    "Processamento das mensagens concluído. Consulte os indicadores.",

  sms_partial:
    "Processamento parcial. Consulte os indicadores para acompanhar as mensagens restantes.",

  sms_no_pending:
    "Não existem novas mensagens pendentes para processamento.",
};

const errorMessages: Record<string, string> = {

  sms_group_not_ready:
    "O grupo ainda não está disponível para processamento.",

  sms_interrupted:
    "O processamento foi interrompido. Atualize a página e consulte os indicadores antes de continuar.",
  invalid_name: "Informe um nome válido.",

  invalid_phone:
    "Informe um número de celular válido com DDD.",

  duplicate_phone:
    "Este número de celular já está cadastrado no grupo.",

  group_locked:
    "Não é possível alterar participantes após o sorteio.",

  operation_failed:
    "Não foi possível concluir a operação. Tente novamente.",

  draw_not_confirmed:
    "Confirme que deseja realizar o sorteio.",

  insufficient_participants:
    "É necessário cadastrar pelo menos três participantes.",

  group_already_drawn:
    "Este grupo já possui um sorteio realizado.",

  draw_generation_failed:
    "Não foi possível gerar o sorteio. Tente novamente.",

  draw_conflict:
    "Outra operação está em andamento. Atualize a página e verifique o status do grupo antes de tentar novamente.",

  draw_failed:
    "Não foi possível confirmar a realização do sorteio. Atualize a página e verifique o status do grupo.",
};

const statusLabels: Record<string, string> = {
  draft: "Em preparação",
  drawn: "Sorteado",
  completed: "Concluído",
};

export default async function GroupPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const { success, error } = await searchParams;

  const supabase = await createClient();

  // Validate authenticated user.

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin");
  }

  // Load authorized group.

  const { data: group, error: groupError } =
    await supabase
      .from("groups")
      .select("id, name, status")
      .eq("id", id)
      .eq("owner_id", user.id)
      .single();

  if (groupError || !group) {
    redirect("/admin/dashboard");
  }

  const locked = group.status !== "draft";

  // Load participants and SMS summary independently.

  const [
    participantsResponse,
    smsSummary,
  ] = await Promise.all([
    supabase
      .from("participants")
      .select("id, name, phone")
      .eq("group_id", group.id)
      .order("name", {
        ascending: true,
      }),

    locked
      ? getSmsGroupSummary(group.id)
          .catch((): SmsGroupSummary | null => null)
      : Promise.resolve(null),
  ]);

  const {
    data: participants,
    error: participantsError,
  } = participantsResponse;

  const participantList = participants ?? [];

  const successMessage =
    typeof success === "string" &&
    Object.hasOwn(successMessages, success)
      ? successMessages[success]
      : null;

  const errorMessage =
    typeof error === "string" &&
    Object.hasOwn(errorMessages, error)
      ? errorMessages[error]
      : null;

  return (
    <div className="min-h-screen bg-background">

      {/* Header */}

      <header className="bg-primary text-white">

        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-5">

          <div className="flex items-center gap-3">

            <Gift
              size={30}
              aria-hidden="true"
            />

            <span className="text-xl font-bold">
              Meu Amigo Secreto
            </span>

          </div>

          <form action={signOut}>

            <button
              type="submit"
              className="flex items-center gap-2 rounded-xl border border-white/40 px-4 py-3 font-semibold"
            >

              <LogOut
                size={20}
                aria-hidden="true"
              />

              Sair

            </button>

          </form>

        </div>

      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-5 py-8">

        {/* Navigation */}

        <Link
          href="/admin/dashboard"
          className="inline-flex items-center gap-2 font-semibold text-primary"
        >

          <ArrowLeft
            size={22}
            aria-hidden="true"
          />

          Voltar aos grupos

        </Link>

        {/* Group information */}

        <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">

          <div className="flex flex-wrap items-center justify-between gap-4">

            <div>

              <p className="text-sm font-semibold text-gray-500">
                GERENCIAMENTO DO GRUPO
              </p>

              <h1 className="mt-2 text-3xl font-bold">
                {group.name}
              </h1>

            </div>

            <span
              className={`rounded-full px-4 py-2 font-semibold ${
                locked
                  ? "bg-green-100 text-green-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >

              {statusLabels[group.status] ??
                group.status}

            </span>

          </div>

        </section>

        {/* Success messages */}

        {successMessage && (

          <div
            role="status"
            className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-5 text-green-900"
          >

            <CheckCircle2
              size={26}
              className="shrink-0"
              aria-hidden="true"
            />

            <p className="text-lg font-semibold">
              {successMessage}
            </p>

          </div>

        )}

        {/* Error messages */}

        {errorMessage && (

          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900"
          >

            <p className="text-lg font-semibold">
              {errorMessage}
            </p>

          </div>

        )}

        {/* Participant count */}

        <section className="flex items-center gap-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">

          <div className="rounded-xl bg-green-50 p-4 text-primary">

            <Users
              size={32}
              aria-hidden="true"
            />

          </div>

          <div>

            <p className="font-medium text-gray-600">
              Participantes cadastrados
            </p>

            <p className="mt-1 text-4xl font-bold">

              {participantsError
                ? "—"
                : participantList.length}

            </p>

          </div>

        </section>

        {/* Locked group warning */}

        {locked && (

          <section className="rounded-2xl border border-green-200 bg-green-50 p-6">

            <div className="flex items-center gap-3 text-primary">

              <LockKeyhole
                size={28}
                aria-hidden="true"
              />

              <h2 className="text-xl font-bold">
                Sorteio realizado
              </h2>

            </div>

            <p className="mt-3 text-lg text-green-900">
              Os participantes deste grupo não podem
              mais ser alterados.
            </p>

            <p className="mt-2 text-green-900">
              Os resultados permanecem confidenciais
              e não são exibidos ao organizador.
            </p>

          </section>

        )}

        {/* SMS administrative summary */}

        {locked && (

          <SmsSummary
            summary={smsSummary}
          />

        )}

        {/* Resume pending SMS */}

        {group.status === "drawn" &&
          smsSummary &&
          smsSummary.pending > 0 && (

            <SmsResumeForm
              groupId={group.id}
              pendingCount={smsSummary.pending}
            />

        )}

        {/* Participants management */}

        {participantsError ? (

          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-900"
          >

            Não foi possível carregar os participantes.
            Atualize a página e tente novamente.

          </div>

        ) : (

          <div
            className={`grid gap-6 ${
              locked
                ? "grid-cols-1"
                : "lg:grid-cols-[1fr_1.5fr]"
            }`}
          >

            {!locked && (

              <ParticipantForm
                key={participantList.length}
                groupId={group.id}
              />

            )}

            <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">

              <h2 className="text-2xl font-bold">
                Participantes
              </h2>

              {participantList.length === 0 ? (

                <p className="mt-5 rounded-xl bg-gray-50 p-5 text-gray-600">
                  Nenhum participante cadastrado.
                </p>

              ) : (

                <div className="mt-5 space-y-4">

                  {participantList.map((participant) => (

                    <ParticipantCard
                      key={`${participant.id}-${participant.name}-${participant.phone}`}
                      groupId={group.id}
                      participant={participant}
                      locked={locked}
                    />

                  ))}

                </div>

              )}

            </section>

          </div>

        )}

        {/* Draw confirmation */}

        {!locked && !participantsError && (

          <DrawForm
            groupId={group.id}
            participantCount={participantList.length}
          />

        )}

      </main>

    </div>
  );
}
