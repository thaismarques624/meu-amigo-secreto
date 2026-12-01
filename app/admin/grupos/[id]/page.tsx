
import Link from "next/link";
import { redirect } from "next/navigation";

import {
  Gift,
  ArrowLeft,
  Users,
  LockKeyhole,
  LogOut,
} from "lucide-react";

import { createClient } from "@/lib/supabase/server";
import { signOut } from "../../dashboard/actions";

import ParticipantForm from "./participant-form";
import ParticipantCard from "./participant-card";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    success?: string;
    error?: string;
  }>;
};

const successMessages: Record<string, string> = {
  added: "Participante cadastrado com sucesso!",
  updated: "Participante atualizado com sucesso!",
  deleted: "Participante excluído com sucesso!",
};

const errorMessages: Record<string, string> = {
  invalid_name: "Informe um nome válido.",
  invalid_phone: "Informe um celular válido com DDD.",
  duplicate_phone: "Este celular já está cadastrado no grupo.",
  group_locked: "Este grupo não permite mais alterações.",
  operation_failed: "Não foi possível concluir a operação.",
};

const statusLabels: Record<string, string> = {
  draft: "Aguardando sorteio",
  drawn: "Sorteado",
  completed: "Concluído",
};

export default async function GroupPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const query = await searchParams;

  const supabase = await createClient();

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin");
  }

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

  const { data: participants, error } =
    await supabase
      .from("participants")
      .select("id, name, phone")
      .eq("group_id", id)
      .order("name", { ascending: true });

  const participantList = participants ?? [];
  const locked = group.status !== "draft";

  return (
    <div className="min-h-screen">

      <header className="bg-primary px-6 py-5 text-white">

        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4">

          <div className="flex items-center gap-3">
            <Gift size={30} aria-hidden="true" />
            <span className="text-xl font-bold">
              Meu Amigo Secreto
            </span>
          </div>

          <form action={signOut}>
            <button
              type="submit"
              className="flex items-center gap-2 rounded-lg border border-white px-4 py-2"
            >
              <LogOut size={20} aria-hidden="true" />
              Sair
            </button>
          </form>

        </div>

      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">

        <Link
          href="/admin/dashboard"
          className="mb-6 inline-flex items-center gap-2 font-semibold text-primary"
        >
          <ArrowLeft size={20} aria-hidden="true" />
          Voltar aos grupos
        </Link>

        <h1 className="break-words text-3xl font-bold text-primary">
          {group.name}
        </h1>

        <p className="mt-2 text-lg text-gray-600">
          {statusLabels[group.status] ?? group.status}
        </p>

        {query.success &&
          successMessages[query.success] && (
            <p
              role="status"
              className="mt-5 rounded-xl bg-green-100 p-4 text-green-900"
            >
              {successMessages[query.success]}
            </p>
          )}

        {query.error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-100 p-4 text-red-900"
          >
            {errorMessages[query.error] ??
              "Ocorreu um erro."}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-100 p-4 text-red-900"
          >
            Não foi possível carregar os participantes.
          </p>
        )}

        {!error && (
          <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-6">

            <Users
              size={28}
              className="mb-3 text-primary"
              aria-hidden="true"
            />

            <p className="text-4xl font-bold text-primary">
              {participantList.length}
            </p>

            <p className="mt-2 text-lg">
              Participantes cadastrados
            </p>

          </section>
        )}

        {locked && (
          <div className="mt-6 flex items-center gap-3 rounded-xl bg-amber-100 p-4 text-amber-900">

            <LockKeyhole
              size={24}
              className="shrink-0"
              aria-hidden="true"
            />

            <p>
              O sorteio já foi realizado. Os participantes
              não podem mais ser alterados.
            </p>

          </div>
        )}

        {!error && (
          <div className="mt-8 grid items-start gap-8 lg:grid-cols-2">

            {!locked && (
              <ParticipantForm
                key={participantList.length}
                groupId={id}
              />
            )}

            <section className={locked ? "lg:col-span-2" : ""}>

              <h2 className="mb-5 text-2xl font-bold text-primary">
                Participantes cadastrados
              </h2>

              {participantList.length === 0 && (
                <div className="rounded-2xl border border-dashed border-gray-400 bg-white p-8 text-center">

                  <Users
                    size={40}
                    className="mx-auto mb-4 text-primary"
                    aria-hidden="true"
                  />

                  <p className="text-lg font-semibold">
                    Nenhum participante cadastrado.
                  </p>

                  <p className="mt-2 text-gray-600">
                    Adicione os participantes para começar.
                  </p>

                </div>
              )}

              <div className="space-y-4">

                {participantList.map((participant) => (
                  <ParticipantCard
                    key={`${participant.id}-${participant.name}-${participant.phone}`}
                    participant={participant}
                    groupId={id}
                    locked={locked}
                  />
                ))}

              </div>

            </section>

          </div>
        )}

        {!locked && !error && (
          <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-6">

            <h2 className="text-2xl font-bold text-primary">
              Sorteio
            </h2>

            <p className="mt-3 text-gray-600">
              Cadastre pelo menos três participantes
              para preparar o sorteio.
            </p>

            <p className="mt-3 font-semibold text-primary">
              {participantList.length >= 3
                ? "Grupo preparado para o sorteio."
                : `Faltam ${3 - participantList.length} participante(s).`}
            </p>

            <button
              type="button"
              disabled
              className="mt-5 flex w-full items-center justify-center gap-3 rounded-xl bg-primary px-6 py-4 text-lg font-bold text-white opacity-50"
            >
              <Gift size={24} aria-hidden="true" />
              Realizar sorteio
            </button>

            <p className="mt-3 text-center text-sm text-gray-600">
              Funcionalidade em desenvolvimento.
            </p>

          </section>
        )}

      </main>
    </div>
  );
}

