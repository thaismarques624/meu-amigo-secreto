
import { redirect } from "next/navigation";
import { Gift, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/server";

export default async function Dashboard() {
  const supabase = await createClient();

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect("/admin");
  }

  return (
    <div className="min-h-screen">

      <header className="bg-primary px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <Gift size={30} aria-hidden="true" />
          <span className="text-xl font-bold">
            Meu Amigo Secreto
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">

        <h1 className="text-3xl font-bold text-primary">
          Painel do organizador
        </h1>

        <p className="mt-3 text-gray-600">
          Conectado como: {user.email}
        </p>

        <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">

          <Users
            size={42}
            className="mb-4 text-primary"
            aria-hidden="true"
          />

          <h2 className="text-2xl font-bold text-primary">
            Meus grupos
          </h2>

          <p className="mt-3 text-lg">
            Aqui você poderá criar grupos e cadastrar
            os participantes do seu amigo secreto.
          </p>

        </section>

      </main>
    </div>
  );
}
