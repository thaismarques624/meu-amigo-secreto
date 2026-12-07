import "server-only";

import {
  MessageSquare,
  ShieldCheck,
  AlertTriangle,
  Clock,
} from "lucide-react";

import type {
  SmsGroupSummary,
} from "@/lib/sms/summary";

type SmsSummaryProps = {
  summary: SmsGroupSummary | null;
};

type MetricTone =
  | "neutral"
  | "success"
  | "warning"
  | "danger";

type MetricCardProps = {
  label: string;
  value: number;
  tone?: MetricTone;
};

type ProgressBarProps = {
  label: string;
  value: number;
  description: string;
};

const numberFormatter =
  new Intl.NumberFormat("pt-BR");

const percentFormatter =
  new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });

const dateFormatter =
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Recife",
  });

const toneClasses: Record<
  MetricTone,
  string
> = {
  neutral:
    "border-gray-200 bg-gray-50 text-gray-900",

  success:
    "border-green-200 bg-green-50 text-green-900",

  warning:
    "border-amber-200 bg-amber-50 text-amber-900",

  danger:
    "border-red-200 bg-red-50 text-red-900",
};

function MetricCard({
  label,
  value,
  tone = "neutral",
}: MetricCardProps) {
  return (
    <div
      className={`rounded-xl border p-4 ${toneClasses[tone]}`}
    >
      <p className="text-base font-medium">
        {label}
      </p>

      <p className="mt-2 text-3xl font-bold tabular-nums">
        {numberFormatter.format(value)}
      </p>
    </div>
  );
}

function ProgressBar({
  label,
  value,
  description,
}: ProgressBarProps) {
  return (
    <div className="space-y-2">

      <div className="flex flex-wrap items-center justify-between gap-2">

        <p className="font-semibold">
          {label}
        </p>

        <p className="text-lg font-bold tabular-nums">
          {percentFormatter.format(value)}%
        </p>

      </div>

      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        className="h-3 overflow-hidden rounded-full bg-gray-200"
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{
            width: `${value}%`,
          }}
        />
      </div>

      <p className="text-sm text-gray-600">
        {description}
      </p>

    </div>
  );
}

export default function SmsSummary({
  summary,
}: SmsSummaryProps) {
  return (
    <section
      aria-labelledby="sms-summary-title"
      className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm sm:p-6"
    >

      {/* Header */}

      <div className="flex items-start gap-3">

        <div className="shrink-0 rounded-xl bg-green-50 p-3 text-primary">
          <MessageSquare
            size={28}
            aria-hidden="true"
          />
        </div>

        <div>

          <h2
            id="sms-summary-title"
            className="text-2xl font-bold"
          >
            Acompanhamento dos SMS
          </h2>

          <p className="mt-1 text-gray-600">
            Acompanhe o processamento
            das mensagens do grupo.
          </p>

        </div>

      </div>

      {/* Simulation notice */}

      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">

        <div className="flex items-center gap-2">

          <ShieldCheck
            size={24}
            className="shrink-0"
            aria-hidden="true"
          />

          <p className="text-lg font-bold">
            Modo de simulação
          </p>

        </div>

        <p className="mt-2">
          O envio real está desabilitado.
          Mensagens simuladas não representam
          entregas de SMS.
        </p>

      </div>

      {/* Summary unavailable */}

      {!summary ? (

        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
        >

          <p className="font-semibold">
            Não foi possível carregar
            os indicadores.
          </p>

          <p className="mt-2">
            Atualize a página para
            tentar novamente.
          </p>

        </div>

      ) : (

        <>

          {/* Main indicators */}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

            <MetricCard
              label="Participantes"
              value={summary.participants}
            />

            <MetricCard
              label="Mensagens geradas"
              value={summary.totalResults}
            />

            <MetricCard
              label="Pendentes"
              value={summary.pending}
              tone={
                summary.pending > 0
                  ? "warning"
                  : "neutral"
              }
            />

            <MetricCard
              label="Em processamento"
              value={summary.processing}
              tone={
                summary.processing > 0
                  ? "warning"
                  : "neutral"
              }
            />

            <MetricCard
              label="Simuladas"
              value={summary.simulated}
              tone={
                summary.simulated > 0
                  ? "success"
                  : "neutral"
              }
            />

            <MetricCard
              label="Entregues"
              value={summary.delivered}
              tone={
                summary.delivered > 0
                  ? "success"
                  : "neutral"
              }
            />

            <MetricCard
              label="Falhas"
              value={summary.totalFailures}
              tone={
                summary.totalFailures > 0
                  ? "danger"
                  : "neutral"
              }
            />

            <MetricCard
              label="Status desconhecido"
              value={summary.unknown}
              tone={
                summary.unknown > 0
                  ? "warning"
                  : "neutral"
              }
            />

          </div>

          {/* Processing and delivery rates */}

          <div className="space-y-6 rounded-xl border border-gray-200 p-4 sm:p-5">

            <ProgressBar
              label="Taxa de processamento"
              value={summary.processingRate}
              description="Mensagens que saíram da fila inicial, incluindo simulações, falhas e outros resultados."
            />

            <ProgressBar
              label="Taxa de entrega real"
              value={summary.deliveryRate}
              description="Mensagens com entrega confirmada em produção."
            />

          </div>

          {/* Provider status details */}

          <details className="rounded-xl border border-gray-200 p-4">

            <summary className="cursor-pointer font-semibold text-primary">
              Ver detalhes dos status
            </summary>

            <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">

              {[
                {
                  label: "Aceitas",
                  value: summary.accepted,
                },
                {
                  label: "Na fila do provedor",
                  value: summary.queued,
                },
                {
                  label: "Em envio",
                  value: summary.sending,
                },
                {
                  label: "Enviadas",
                  value: summary.sent,
                },
                {
                  label: "Falharam",
                  value: summary.failed,
                },
                {
                  label: "Não entregues",
                  value: summary.undelivered,
                },
              ].map((item) => (

                <div
                  key={item.label}
                  className="rounded-lg bg-gray-50 p-3"
                >

                  <dt className="text-sm text-gray-600">
                    {item.label}
                  </dt>

                  <dd className="mt-1 text-xl font-bold">
                    {numberFormatter.format(
                      item.value
                    )}
                  </dd>

                </div>

              ))}

            </dl>

          </details>

          {/* Operational warning */}

          {(summary.totalFailures > 0 ||
            summary.unknown > 0) && (

            <div
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900"
            >

              <div className="flex items-center gap-2">

                <AlertTriangle
                  size={24}
                  className="shrink-0"
                  aria-hidden="true"
                />

                <p className="font-bold">
                  Existem mensagens que
                  precisam de atenção.
                </p>

              </div>

              <p className="mt-2">
                Não realize um novo sorteio.
                Mensagens com resultado
                desconhecido não devem ser
                reenviadas automaticamente.
              </p>

            </div>

          )}

          {/* Operational information */}

          <div className="space-y-2 border-t border-gray-200 pt-4 text-sm text-gray-600">

            <p>
              Tentativas registradas:{" "}

              <strong className="text-gray-900">
                {numberFormatter.format(
                  summary.totalAttempts
                )}
              </strong>

            </p>

            <div className="flex items-center gap-2">

              <Clock
                size={18}
                className="shrink-0"
                aria-hidden="true"
              />

              <p>
                Última atualização:{" "}

                {summary.lastUpdate
                  ? dateFormatter.format(
                      new Date(
                        summary.lastUpdate
                      )
                    )
                  : "Ainda não disponível"}
              </p>

            </div>

          </div>

        </>

      )}

    </section>
  );
}