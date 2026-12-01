import Link from "next/link";
import {
  Gift,
  Users,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">

      {/* Cabeçalho */}
      <header className="bg-primary px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <Gift size={30} aria-hidden="true" />

          <span className="text-xl font-bold">
            Meu Amigo Secreto
          </span>
        </div>
      </header>

      {/* Conteúdo principal */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center px-6 py-14">

        <Gift
          size={72}
          className="mb-6 text-secondary"
          aria-hidden="true"
        />

        <h1 className="text-center text-4xl font-bold text-primary md:text-5xl">
          A alegria está na surpresa!
        </h1>

        <p className="mt-5 max-w-xl text-center text-lg leading-relaxed">
          Organize seu amigo secreto de forma simples,
          segura e divertida.
        </p>

        {/* Áreas de acesso */}
        <div className="mt-12 grid w-full gap-6 md:grid-cols-2">

          {/* Administrador */}
          <section className="flex flex-col rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">

            <Users
              size={42}
              className="mb-5 text-primary"
              aria-hidden="true"
            />

            <h2 className="text-2xl font-bold text-primary">
              Organizar sorteio
            </h2>

            <p className="mb-8 mt-4 flex-1 text-lg leading-relaxed">
              Cadastre os participantes e envie os
              resultados automaticamente por SMS.
            </p>

            <Link
              href="/admin"
              className="flex items-center justify-center gap-3 rounded-xl bg-primary px-5 py-4 text-center text-lg font-semibold text-white transition hover:brightness-110"
            >
              Acessar organização
              <ArrowRight size={22} aria-hidden="true" />
            </Link>

          </section>

          {/* Participante */}
          <section className="flex flex-col rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">

            <Gift
              size={42}
              className="mb-5 text-secondary"
              aria-hidden="true"
            />

            <h2 className="text-2xl font-bold text-secondary">
              Meu sorteio
            </h2>

            <p className="mb-8 mt-4 flex-1 text-lg leading-relaxed">
              Consulte quem você tirou no amigo secreto.
            </p>

            <Link
              href="/participante"
              className="flex items-center justify-center gap-3 rounded-xl bg-secondary px-5 py-4 text-center text-lg font-semibold text-white transition hover:brightness-110"
            >
              Consultar meu sorteio
              <ArrowRight size={22} aria-hidden="true" />
            </Link>

          </section>

        </div>

        <div className="mt-10 flex items-center gap-2 text-primary">
          <ShieldCheck size={22} aria-hidden="true" />

          <p className="text-base font-medium">
            Seu segredo está protegido.
          </p>
        </div>

      </main>

      {/* Rodapé */}
      <footer className="border-t border-gray-200 px-6 py-6 text-center text-sm text-gray-600">
        Meu Amigo Secreto — Sorteie, compartilhe e surpreenda!
      </footer>

    </div>
  );
}
