"use client";

import { useFormStatus } from "react-dom";

import {
  RefreshCw,
  LoaderCircle,
} from "lucide-react";

import {
  resumeSmsProcessing,
} from "./draw-actions";

interface SmsResumeFormProps {
  groupId: string;
  pendingCount: number;
}

function ResumeButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-4 text-lg font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
    >
      {pending ? (
        <>
          <LoaderCircle
            size={22}
            className="animate-spin"
            aria-hidden="true"
          />

          Processando mensagens...
        </>
      ) : (
        <>
          <RefreshCw
            size={22}
            aria-hidden="true"
          />

          Continuar processamento
        </>
      )}
    </button>
  );
}

export default function SmsResumeForm({
  groupId,
  pendingCount,
}: SmsResumeFormProps) {
  if (pendingCount <= 0) {
    return null;
  }

  return (
    <section className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50 p-5">

      <h2 className="text-xl font-bold text-amber-900">
        Mensagens pendentes
      </h2>

      <p className="text-lg text-amber-900">
        Existem {pendingCount} mensagem(ns)
        aguardando processamento.
      </p>

      <p className="text-amber-800">
        Continue o processamento sem realizar
        um novo sorteio. Apenas mensagens ainda
        pendentes serão selecionadas.
      </p>

      <form action={resumeSmsProcessing}>
        <input
          type="hidden"
          name="group_id"
          value={groupId}
        />

        <ResumeButton />
      </form>

    </section>
  );
}