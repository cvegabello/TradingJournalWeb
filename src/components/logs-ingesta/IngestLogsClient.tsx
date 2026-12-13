'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  FileWarning,
  FolderSync,
  Loader2,
  RefreshCw,
  ScrollText,
  Search,
  XCircle,
} from 'lucide-react';

import type { IngestLogStatus, SourceOrigin } from '@/db/schema';
import type { IngestLogRow } from '@/lib/ingest-logs';

interface IngestLogsInitialData {
  logs: IngestLogRow[];
  recentFailures24h: number;
  totalCount: number;
  retentionDays: number;
  strategies: string[];
  accounts: string[];
}

function formatIsoDateTime(iso: string): string {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.replace('T', ' ');
  return d.toLocaleString('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatOriginLabel(origin: SourceOrigin): {
  label: string;
  classes: string;
} {
  switch (origin) {
    case 'NT8_HTTP':
      return {
        label: 'NT8 HTTP',
        classes: 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30',
      };
    case 'NT8_INBOX':
      return {
        label: 'NT8 Inbox',
        classes: 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30',
      };
    case 'CSV_IMPORT':
      return {
        label: 'CSV / Excel',
        classes: 'bg-violet-500/15 text-violet-300 ring-1 ring-violet-500/30',
      };
  }
}

export function IngestLogsClient({
  initialData,
}: {
  initialData: IngestLogsInitialData;
}) {
  const [logs, setLogs] = useState<IngestLogRow[]>(initialData.logs);
  const [recentFailures24h, setRecentFailures24h] = useState(
    initialData.recentFailures24h
  );
  const [totalCount, setTotalCount] = useState(initialData.totalCount);
  const [retentionDays, setRetentionDays] = useState(
    initialData.retentionDays
  );
  const [strategies, setStrategies] = useState<string[]>(
    initialData.strategies
  );
  const [accounts, setAccounts] = useState<string[]>(initialData.accounts);

  // Filtros
  const [statusFilter, setStatusFilter] = useState<'ALL' | IngestLogStatus>(
    'ALL'
  );
  const [originFilter, setOriginFilter] = useState<'ALL' | SourceOrigin>('ALL');
  const [strategyFilter, setStrategyFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [isSyncingInbox, setIsSyncingInbox] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchLogs = useCallback(async () => {
    setIsLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'ALL') qs.set('status', statusFilter);
      if (originFilter !== 'ALL') qs.set('origin', originFilter);
      if (strategyFilter) qs.set('strategy', strategyFilter);
      if (accountFilter) qs.set('account', accountFilter);
      if (debouncedSearch) qs.set('search', debouncedSearch);

      const res = await fetch(`/api/ingest/logs?${qs.toString()}`, {
        cache: 'no-store',
      });
      const data = (await res.json()) as IngestLogsInitialData & {
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Error cargando logs de ingesta.');
      }

      setLogs(data.logs);
      setRecentFailures24h(data.recentFailures24h);
      setTotalCount(data.totalCount);
      setRetentionDays(data.retentionDays);
      setStrategies(data.strategies);
      setAccounts(data.accounts);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error cargando logs.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [
    statusFilter,
    originFilter,
    strategyFilter,
    accountFilter,
    debouncedSearch,
  ]);

  useEffect(() => {
    void fetchLogs();
  }, [fetchLogs]);

  const handleSyncInbox = async () => {
    setIsSyncingInbox(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/ingest/inbox', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error procesando carpeta inbox/.');
      }
      const s = data.summary as {
        pendingFound: number;
        processed: number;
        failed: number;
      };
      setFeedback({
        type: s.failed > 0 ? 'error' : 'ok',
        text:
          s.pendingFound === 0
            ? 'No había archivos .json pendientes en inbox/.'
            : `Inbox procesado: ${s.processed} aceptado(s), ${s.failed} fallido(s) (movidos a inbox/failed/).`,
      });
      await fetchLogs();
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error ? err.message : 'Error sincronizando inbox/.',
      });
    } finally {
      setIsSyncingInbox(false);
    }
  };

  const resetFilters = () => {
    setStatusFilter('ALL');
    setOriginFilter('ALL');
    setStrategyFilter('');
    setAccountFilter('');
    setSearchInput('');
    setDebouncedSearch('');
  };

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-slate-100">
            <ScrollText className="h-6 w-6 text-sky-400" />
            Logs de Ingesta (NT8 &amp; CSV)
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Auditoría completa en tiempo real de envíos HTTP (<code>/api/ingest</code>), carpeta offline (<code>inbox/</code>) y cargas CSV/Excel. Retención automática: <strong>{retentionDays} días</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {recentFailures24h > 0 ? (
            <button
              type="button"
              onClick={() => setStatusFilter('FAIL')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
            >
              <AlertOctagon className="h-4 w-4 text-rose-400" />
              <span>{recentFailures24h} fallo(s) en últimas 24h</span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Sin fallos recientes (24h)</span>
            </span>
          )}

          <button
            type="button"
            disabled={isSyncingInbox}
            onClick={() => void handleSyncInbox()}
            className="inline-flex items-center gap-2 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3.5 py-2 text-xs font-semibold text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
          >
            {isSyncingInbox ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FolderSync className="h-4 w-4" />
            )}
            <span>Procesar inbox/</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => void fetchLogs()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-sky-500/40 hover:text-white disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`}
            />
            <span>Actualizar</span>
          </button>
        </div>
      </header>

      {feedback && (
        <div
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
        >
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Barra de Filtros */}
      <section className="rounded-xl border border-slate-800 bg-[#0f1624] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Filtro rápido de Estado */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Estado:
            </span>
            {(
              [
                { id: 'ALL', label: 'Todos' },
                { id: 'FAIL', label: 'Solo FAIL' },
                { id: 'CARGADO', label: 'Solo CARGADO' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === opt.id
                    ? opt.id === 'FAIL'
                      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                      : opt.id === 'CARGADO'
                        ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                        : 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                    : 'border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-400">
            Mostrando <strong className="text-slate-200">{logs.length}</strong> de{' '}
            <strong className="text-slate-200">{totalCount}</strong> registros
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Origen
            </label>
            <select
              value={originFilter}
              onChange={(e) =>
                setOriginFilter(e.target.value as 'ALL' | SourceOrigin)
              }
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="ALL">Todos los orígenes</option>
              <option value="NT8_HTTP">NT8 HTTP (/api/ingest)</option>
              <option value="NT8_INBOX">NT8 Inbox (inbox/)</option>
              <option value="CSV_IMPORT">CSV / Excel manual</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Estrategia
            </label>
            <select
              value={strategyFilter}
              onChange={(e) => setStrategyFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="">Todas</option>
              {strategies.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Cuenta
            </label>
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-500"
            >
              <option value="">Todas</option>
              {accounts.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-400">
              Buscar en descripción, referencia o resumen
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Ej. RunId, sellada, inbox/failed, Zod, Ratchet..."
                  className="w-full rounded-lg border border-slate-700 bg-[#0b0f19] py-2 pl-9 pr-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-sky-500"
                />
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
              >
                Limpiar
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Tabla de Logs de Ingesta */}
      <section className="rounded-xl border border-slate-800 bg-[#0f1624] overflow-hidden">
        {logs.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            No hay logs de ingesta que coincidan con los filtros actuales.
          </div>
        ) : (
          <div className="max-h-[650px] overflow-x-auto overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-800 bg-[#0d1422] text-xs uppercase tracking-wider text-slate-400 shadow-[0_1px_0_0_#1e293b]">
                <tr>
                  <th className="px-4 py-3.5">Carga</th>
                  <th className="px-4 py-3.5">Trade / Sesión</th>
                  <th className="px-4 py-3.5">Cuenta</th>
                  <th className="px-4 py-3.5">Estrategia · Ver.</th>
                  <th className="px-4 py-3.5">Origen</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-4 py-3.5">Resumen</th>
                  <th className="px-4 py-3.5">Descripción y Referencia</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {logs.map((row) => {
                  const originMeta = formatOriginLabel(row.origin);
                  const isInboxFailedRef =
                    row.sourceRef?.startsWith('inbox/failed/') ?? false;

                  return (
                    <tr
                      key={row.id}
                      className={`transition hover:bg-slate-800/35 ${
                        row.status === 'FAIL' ? 'bg-rose-950/15' : ''
                      }`}
                    >
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-300">
                        {formatIsoDateTime(row.loadedAt)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-200">
                        <div>{row.tradeTime.replace('T', ' ')}</div>
                        {row.sessionDate && (
                          <div className="text-[11px] text-slate-500">
                            Sesión: {row.sessionDate}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-medium text-sky-300">
                          {row.accountName}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-200">
                        {row.strategyVersion}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-semibold ${originMeta.classes}`}
                        >
                          {originMeta.label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {row.status === 'CARGADO' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            CARGADO
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-xs font-semibold text-rose-300 ring-1 ring-rose-500/40">
                            <XCircle className="h-3.5 w-3.5" />
                            FAIL
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-semibold tabular-nums text-slate-200">
                        {row.summaryText || '—'}
                      </td>
                      <td className="max-w-md px-4 py-3 text-xs">
                        <div
                          className={
                            row.status === 'FAIL'
                              ? 'text-rose-200'
                              : 'text-slate-300'
                          }
                        >
                          {row.description}
                        </div>
                        {row.sourceRef && (
                          <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                            {isInboxFailedRef ? (
                              <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-amber-300 ring-1 ring-amber-500/30">
                                <FileWarning className="h-3.5 w-3.5" />
                                Archivo movido: {row.sourceRef}
                              </span>
                            ) : (
                              <span className="truncate" title={row.sourceRef}>
                                Ref: {row.sourceRef}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
