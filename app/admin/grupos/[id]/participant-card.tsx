
"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import {
  UserRound,
  Pencil,
  Trash2,
  Save,
  X,
} from "lucide-react";

import {
  updateParticipant,
  deleteParticipant,
} from "./actions";

import {
  formatPhoneInput,
  formatStoredPhone,
} from "@/lib/utils/phone";

type Participant = {
  id: string;
  name: string;
  phone: string;
};

type Props = {
  participant: Participant;
  groupId: string;
  locked: boolean;
};

function ActionButton({
  deleting = false,
}: {
  deleting?: boolean;
}) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className={`flex items-center justify-center gap-2 rounded-lg px-4 py-3 font-semibold text-white disabled:opacity-50 ${
        deleting ? "bg-secondary" : "bg-primary"
      }`}
    >
      {deleting ? (
        <Trash2 size={18} aria-hidden="true" />
      ) : (
        <Save size={18} aria-hidden="true" />
      )}

      {pending
        ? "Processando..."
        : deleting
          ? "Confirmar exclusão"
          : "Salvar alterações"}
    </button>
  );
}

export default function ParticipantCard({
  participant,
  groupId,
  locked,
}: Props) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] =
    useState(false);

  const [name, setName] = useState(
    participant.name
  );

  const [phone, setPhone] = useState(
    formatStoredPhone(participant.phone)
  );

  return (
    <article className="rounded-2xl border border-gray-200 bg-white p-5">

      <div className="flex items-center gap-4">

        <UserRound
          size={32}
          className="shrink-0 text-primary"
          aria-hidden="true"
        />

        <div className="min-w-0 flex-1">
          <h3 className="break-words text-xl font-bold">
            {participant.name}
          </h3>

          <p className="mt-1 text-lg text-gray-600">
            {formatStoredPhone(participant.phone)}
          </p>
        </div>

      </div>

      {!locked && !editing && !confirmDelete && (
        <div className="mt-5 flex flex-wrap gap-3">

          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex items-center gap-2 rounded-lg border border-primary px-4 py-3 font-semibold text-primary"
          >
            <Pencil size={18} aria-hidden="true" />
            Editar
          </button>

          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="flex items-center gap-2 rounded-lg border border-secondary px-4 py-3 font-semibold text-secondary"
          >
            <Trash2 size={18} aria-hidden="true" />
            Excluir
          </button>

        </div>
      )}

      {!locked && editing && (
        <form
          action={updateParticipant}
          className="mt-5 space-y-4 border-t border-gray-200 pt-5"
        >

          <input
            type="hidden"
            name="group_id"
            value={groupId}
          />

          <input
            type="hidden"
            name="participant_id"
            value={participant.id}
          />

          <label className="block">
            <span className="mb-2 block font-semibold">
              Nome completo
            </span>

            <input
              name="name"
              value={name}
              onChange={(event) =>
                setName(event.target.value)
              }
              minLength={2}
              maxLength={100}
              required
              className="w-full rounded-lg border border-gray-400 p-3 text-lg"
            />
          </label>

          <label className="block">
            <span className="mb-2 block font-semibold">
              Celular com DDD
            </span>

            <input
              name="phone"
              type="tel"
              value={phone}
              onChange={(event) =>
                setPhone(
                  formatPhoneInput(event.target.value)
                )
              }
              minLength={15}
              maxLength={15}
              required
              className="w-full rounded-lg border border-gray-400 p-3 text-lg"
            />
          </label>

          <div className="flex flex-wrap gap-3">

            <ActionButton />

            <button
              type="button"
              onClick={() => {
                setName(participant.name);
                setPhone(
                  formatStoredPhone(participant.phone)
                );
                setEditing(false);
              }}
              className="flex items-center gap-2 rounded-lg border border-gray-400 px-4 py-3"
            >
              <X size={18} aria-hidden="true" />
              Cancelar
            </button>

          </div>

        </form>
      )}

      {!locked && confirmDelete && (
        <form
          action={deleteParticipant}
          className="mt-5 space-y-4 rounded-xl bg-red-50 p-4"
        >

          <input
            type="hidden"
            name="group_id"
            value={groupId}
          />

          <input
            type="hidden"
            name="participant_id"
            value={participant.id}
          />

          <p className="font-semibold text-red-900">
            Deseja excluir {participant.name} do grupo?
          </p>

          <p className="text-sm text-red-800">
            Esta ação não poderá ser desfeita.
          </p>

          <div className="flex flex-wrap gap-3">

            <ActionButton deleting />

            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-lg border border-gray-400 bg-white px-4 py-3"
            >
              Cancelar
            </button>

          </div>

        </form>
      )}

    </article>
  );
}
