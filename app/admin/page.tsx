
"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Gift,
  LockKeyhole,
  ArrowLeft,
  Eye,
  EyeOff,
} from "lucide-react";

import { createClient } from "@/lib/supabase/client";

export default function AdminLogin() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setLoading(true);
    setError("");

    try {
      const supabase = createClient();

      const { error } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

      if (error) {
        setError("E-mail ou senha inválidos.");
        return;
      }

      router.replace("/admin/dashboard");
      router.refresh();

    } catch {
      setError(
        "Não foi possível entrar. Tente novamente."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">

      <header className="bg-primary px-6 py-5 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3">
          <Gift size={30} aria-hidden="true" />
          <span className="text-xl font-bold">
            Meu Amigo Secreto
          </span>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-6 py-12">

        <section className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">

          <LockKeyhole
            size={48}
            className="mx-auto mb-5 text-primary"
            aria-hidden="true"
          />

          <h1 className="text-center text-3xl font-bold text-primary">
            Área do organizador
          </h1>

          <p className="mt-3 text-center text-lg text-gray-600">
            Entre para organizar seu amigo secreto.
          </p>

          <form
            onSubmit={handleLogin}
            className="mt-8 space-y-5"
          >

            <div>
              <label
                htmlFor="email"
                className="mb-2 block text-lg font-semibold"
              >
                E-mail
              </label>

              <input
                id="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) =>
                  setEmail(event.target.value)
                }
                placeholder="Digite seu e-mail"
                required
                className="w-full rounded-xl border border-gray-400 px-4 py-3 text-lg"
              />
            </div>

            <div>
              <label
                htmlFor="password"
                className="mb-2 block text-lg font-semibold"
              >
                Senha
              </label>

              <div className="relative">

                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) =>
                    setPassword(event.target.value)
                  }
                  placeholder="Digite sua senha"
                  required
                  className="w-full rounded-xl border border-gray-400 px-4 py-3 pr-14 text-lg"
                />

                <button
                  type="button"
                  aria-label={
                    showPassword
                      ? "Ocultar senha"
                      : "Mostrar senha"
                  }
                  onClick={() =>
                    setShowPassword(!showPassword)
                  }
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-2 text-gray-600"
                >
                  {showPassword ? <EyeOff /> : <Eye />}
                </button>

              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 p-3 text-red-800"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-primary px-5 py-4 text-lg font-bold text-white hover:brightness-110 disabled:opacity-50"
            >
              {loading ? "Entrando..." : "Entrar"}
            </button>

          </form>

          <Link
            href="/"
            className="mt-6 flex items-center justify-center gap-2 font-medium text-primary"
          >
            <ArrowLeft size={20} aria-hidden="true" />
            Voltar ao início
          </Link>

        </section>
      </main>
    </div>
  );
}
