
"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { UserPlus } from "lucide-react";

import { addParticipant } from "./actions";
import { formatPhoneInput } from "@/lib/utils/phone";

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-4 text-lg font-bold text-white disabled:opacity-50"
    >
      <UserPlus size={22} aria-hidden="true" />

      {pending
        ? "Cadastrando..."
        : "Adicionar participante"}
    </button>
  );
}

export default function ParticipantForm({
  groupId,
}: {
  groupId: string;
}) {
  const [phone, setPhone] = useState("");

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6">

      <h2 className="text-2xl font-bold text-primary">
        Adicionar participante
      </h2>

      <p className="mt-2 text-gray-600">
        Informe o nome e o celular que receberá
        o resultado por SMS.
      </p>

      <form
        action={addParticipant}
        className="mt-6 space-y-5"
      >

        <input
          type="hidden"
          name="group_id"
          value={groupId}
        />

        <div>
          <label
            htmlFor="participant-name"
            className="mb-2 block text-lg font-semibold"
          >
            Nome completo
          </label>

          <input
            id="participant-name"
            name="name"
            type="text"
            minLength={2}
            maxLength={100}
            required
            placeholder="Digite o nome"
            className="w-full rounded-xl border border-gray-400 px-4 py-3 text-lg"
          />
        </div>

        <div>
          <label
            htmlFor="participant-phone"
            className="mb-2 block text-lg font-semibold"
          >
            Celular com DDD
          </label>

          <input
            id="participant-phone"
            name="phone"
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(event) =>
              setPhone(
                formatPhoneInput(event.target.value)
              )
            }
            minLength={15}
            maxLength={15}
            required
            placeholder="(83) 99999-9999"
            className="w-full rounded-xl border border-gray-400 px-4 py-3 text-lg"
          />

          <p className="mt-2 text-sm text-gray-600">
            Utilize um celular brasileiro com DDD.
          </p>
        </div>

        <SubmitButton />

      </form>
    </section>
  );
}
