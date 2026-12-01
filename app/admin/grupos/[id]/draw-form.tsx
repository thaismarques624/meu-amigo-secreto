"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

import {
  Shuffle,
  AlertTriangle,
  LockKeyhole,
  LoaderCircle,
  X,
} from "lucide-react";

import { performDraw } from "./draw-actions";

type DrawFormProps = {
  groupId: string;
  participantCount: number;
};

function ConfirmButton({
  confirmed,
}: {
  confirmed: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={!confirmed || pending}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-4 text-lg font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
    >
      {pending ? (
        <>
          <LoaderCircle
            size={22}
            className="animate-spin"
            aria-hidden="true"
          />
          Realizando sorteio...
        </>
      ) : (
        <>
          <Shuffle size={22} aria-hidden="true" />
          Confirmar sorteio
        </>
      )}
    </button>
  );
}

function CancelButton({
  onCancel,
}: {
  onCancel: () => void;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="button"
      onClick={onCancel}
      disabled={pending}
      className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-300 px-5 py-3 font-semibold disabled:opacity-50"
    >
      <X size={20} aria-hidden="true" />
      Cancelar
    </button>
  );
}

export default function DrawForm({
  groupId,
  participantCount,
}: DrawFormProps) {
  const [showConfirmation, setShowConfirmation] =
    useState(false);

  const [confirmed, setConfirmed] =
    useState(false);

  const minimumParticipants = 3;

  const canDraw =
    participantCount >= minimumParticipants;

  const missingParticipants = Math.max(
    0,
    minimumParticipants - participantCount
  );

  function cancelConfirmation() {
    setShowConfirmation(false);
    setConfirmed(false);
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">

      <div className="flex items-center gap-3">
        <Shuffle
          size={28}
          className="text-primary"
          aria-hidden="true"
        />

        <h2 className="text-2xl font-bold">
          Sorteio
        </h2>
      </div>

      <p className="mt-3 text-lg text-gray-600">
        {participantCount} participante(s)
        cadastrado(s).
      </p>

      {!canDraw && (
        <div className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-900">
          <p className="font-semibold">
            Ainda não é possível realizar o sorteio.
          </p>

          <p className="mt-2">
            Cadastre mais {missingParticipants}
            {" "}participante(s) para continuar.
          </p>
        </div>
      )}

      {canDraw && !showConfirmation && (
        <div className="mt-5 rounded-xl bg-green-50 p-4 text-green-900">
          O grupo está preparado para o sorteio.
        </div>
      )}

      {!showConfirmation && (
        <button
          type="button"
          disabled={!canDraw}
          onClick={() => setShowConfirmation(true)}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-4 text-lg font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Shuffle size={22} aria-hidden="true" />
          Realizar sorteio
        </button>
      )}

      {canDraw && showConfirmation && (
        <div className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-5">

          <div className="flex items-center gap-2 text-amber-900">
            <AlertTriangle
              size={26}
              aria-hidden="true"
            />

            <h3 className="text-xl font-bold">
              Confirmar sorteio
            </h3>
          </div>

          <p className="mt-4 text-lg">
            Você está prestes a realizar o sorteio
            para {participantCount} participantes.
          </p>

          <p className="mt-3 font-semibold">
            Após a confirmação, não será possível:
          </p>

          <ul className="mt-2 list-disc space-y-2 pl-6">
            <li>Adicionar novos participantes.</li>
            <li>Editar participantes cadastrados.</li>
            <li>Excluir participantes.</li>
            <li>Realizar um novo sorteio.</li>
          </ul>

          <div className="mt-4 flex items-start gap-2 rounded-xl bg-white p-4">
            <LockKeyhole
              size={22}
              className="shrink-0 text-primary"
              aria-hidden="true"
            />

            <p>
              Os resultados são confidenciais e
              não serão exibidos ao organizador.
            </p>
          </div>

          <form
            action={performDraw}
            className="mt-5 space-y-4"
          >
            <input
              type="hidden"
              name="group_id"
              value={groupId}
            />

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-amber-300 bg-white p-4">

              <input
                type="checkbox"
                name="confirm_draw"
                value="yes"
                required
                checked={confirmed}
                onChange={(event) =>
                  setConfirmed(event.target.checked)
                }
                className="mt-1 h-6 w-6 shrink-0 accent-green-800"
              />

              <span className="text-lg font-medium">
                Estou ciente de que o sorteio é
                definitivo e desejo continuar.
              </span>

            </label>

            <ConfirmButton confirmed={confirmed} />

            <CancelButton
              onCancel={cancelConfirmation}
            />
          </form>
        </div>
      )}
    </section>
  );
}