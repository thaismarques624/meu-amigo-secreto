 
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Gift,
  Users,
  UserRound,
  Plus,
  LogOut,
  ChevronRight,
} from "lucide-react";

import { createClient } from "@/lib/supabase/server";
import { createGroup, signOut } from "./actions";

type PageProps = {
  searchParams: Promise<{
    error?: string;
    success?: string;
  }>;
};

const statusLabels: Record<string, string> = {
  draft: "Aguardando sorteio",
  drawn: "Sorteado",
  completed: "Concluído",
};

const errorMessages: Record<string, string> = {
  invalid_name: "Informe um nome entre 3 e 100 caracteres.",
  create_failed: "Não foi possível criar o grupo.",
  logout_failed: "Não foi possível sair. Tente novamente.",
};

export default async function Dashboard({
  searchParams,
}: PageProps) {
  const supabase = await createClient();
  const params = await searchParams;

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    redirect("/admin");
  }

  const { data: groups, error } = await supabase
    .from("groups")
    .select("id, name, status, created_at, participants(count)")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  const groupList = groups ?? [];

  const totalParticipants = groupList.reduce(
    (total, group) =>
      total + (group.participants?.[0]?.count ?? 0),
    0
  );

  const totalDrawn = groupList.filter(
    (group) =>
      group.status === "drawn" ||
      group.status === "completed"
  ).length;

  return (
    <div className="min-h-screen">

      {/* Cabeçalho */}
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
              className="flex items-center gap-2 rounded-lg border border-white px-4 py-2 font-semibold"
            >
              <LogOut size={20} aria-hidden="true" />
              Sair
            </button>
          </form>

        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">

        {/* Identificação do organizador */}
        <h1 className="text-3xl font-bold text-primary">
          Painel do organizador
        </h1>

        <p className="mt-2 text-lg text-gray-600">
          Organize seus grupos e prepare suas surpresas.
        </p>

        <p className="mt-2 break-all text-sm text-gray-600">
          Conectado como: {user.email}
        </p>

        {/* Mensagens de sucesso */}
        {params.success === "created" && (
          <p
            role="status"
            className="mt-5 rounded-xl bg-green-100 p-4 text-green-900"
          >
            Grupo criado com sucesso!
          </p>
        )}

        {/* Mensagens de erro */}
        {params.error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-100 p-4 text-red-900"
          >
            {errorMessages[params.error] ??
              "Ocorreu um erro. Tente novamente."}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="mt-5 rounded-xl bg-red-100 p-4 text-red-900"
          >
            Não foi possível carregar os grupos.
          </p>
        )}

        {/* Indicadores */}
        {!error && (
          <section className="mt-8 grid gap-4 sm:grid-cols-3">

            <article className="rounded-2xl border border-gray-200 bg-white p-6">
              <Users
                className="mb-3 text-primary"
                aria-hidden="true"
              />

              <p className="text-4xl font-bold text-primary">
                {groupList.length}
              </p>

              <p className="mt-2 text-lg">
                Meus grupos
              </p>
            </article>

            <article className="rounded-2xl border border-gray-200 bg-white p-6">
              <UserRound
                className="mb-3 text-primary"
                aria-hidden="true"
              />

              <p className="text-4xl font-bold text-primary">
                {totalParticipants}
              </p>

              <p className="mt-2 text-lg">
                Participantes
              </p>
            </article>

            <article className="rounded-2xl border border-gray-200 bg-white p-6">
              <Gift
                className="mb-3 text-secondary"
                aria-hidden="true"
              />

              <p className="text-4xl font-bold text-primary">
                {totalDrawn}
              </p>

              <p className="mt-2 text-lg">
                Sorteios realizados
              </p>
            </article>

          </section>
        )}

        {/* Formulário de criação de grupos */}
        <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-6">

          <h2 className="flex items-center gap-2 text-2xl font-bold text-primary">
            <Plus aria-hidden="true" />
            Criar novo grupo
          </h2>

          <form
            action={createGroup}
            className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end"
          >

            <div className="flex-1">
              <label
                htmlFor="name"
                className="mb-2 block text-lg font-semibold"
              >
                Nome do grupo
              </label>

              <input
                id="name"
                name="name"
                type="text"
                minLength={3}
                maxLength={100}
                required
                placeholder="Ex.: Natal em família"
                className="w-full rounded-xl border border-gray-400 px-4 py-3 text-lg"
              />
            </div>

            <button
              type="submit"
              className="rounded-xl bg-primary px-6 py-3 text-lg font-bold text-white"
            >
              Criar grupo
            </button>

          </form>

        </section>

        {/* Listagem de grupos */}
        <section className="mt-8">

          <h2 className="mb-5 text-2xl font-bold text-primary">
            Meus grupos
          </h2>

          {/* Estado vazio */}
          {!error && groupList.length === 0 && (
            <div className="rounded-2xl border border-dashed border-gray-400 bg-white p-10 text-center">

              <Gift
                size={48}
                className="mx-auto mb-4 text-primary"
                aria-hidden="true"
              />

              <h3 className="text-xl font-bold">
                Você ainda não possui grupos.
              </h3>

              <p className="mt-2 text-gray-600">
                Crie seu primeiro grupo para começar.
              </p>

            </div>
          )}

          {/* Cards dos grupos */}
          <div className="grid gap-4 sm:grid-cols-2">

            {groupList.map((group) => (
              <article
                key={group.id}
                className="rounded-2xl border border-gray-200 bg-white p-6"
              >

                <div className="flex items-center gap-3">

                  <Gift
                    size={30}
                    className="shrink-0 text-secondary"
                    aria-hidden="true"
                  />

                  <h3 className="break-words text-xl font-bold text-primary">
                    {group.name}
                  </h3>

                </div>

                <p className="mt-4 text-lg">
                  {group.participants?.[0]?.count ?? 0}
                  {" participantes"}
                </p>

                <p className="mt-3 font-semibold text-primary">
                  {statusLabels[group.status] ?? group.status}
                </p>

                {/* Botão individual de gerenciamento */}
                <Link
                  href={`/admin/grupos/${group.id}`}
                  className="mt-5 flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 font-semibold text-white"
                >
                  Gerenciar grupo

                  <ChevronRight
                    size={20}
                    aria-hidden="true"
                  />
                </Link>

              </article>
            ))}

          </div>

        </section>

      </main>
    </div>
  );
}
