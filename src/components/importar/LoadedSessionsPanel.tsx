'use client';

import { useMemo, useState } from 'react';
import {
  CalendarOff,
  Camera,
  Filter,
  FolderSync,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';

import type { StrategyWithVersions } from '@/lib/catalogs';
import type { LoadedSessionSummary } from '@/lib/sessions-service';

interface LoadedSessionsPanelProps {
  sessions: LoadedSessionSummary[];
  strategies: StrategyWithVersions[];
  onRefresh: () => Promise<void>;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
}

function formatMoney(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

/**
 * Convierte CURRENT_TIMESTAMP de SQLite ("YYYY-MM-DD HH:MM:SS" en UTC) a hora local legible.
 */
function formatUploadTimestamp(rawUtc: string): string {
  const normalized = rawUtc.includes('T')
    ? rawUtc
    : `${rawUtc.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return rawUtc;
  }
  return new Intl.DateTimeFormat('es-CO', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(date);
}

export function LoadedSessionsPanel({
  sessions,
  strategies,
  onRefresh,
  onFeedback,
}: LoadedSessionsPanelProps) {
  const [strategyFilter, setStrategyFilter] = useState('');
  const [versionFilter, setVersionFilter] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'trades' | 'zero'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchText, setSearchText] = useState('');

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);
  const [updatingSessionId, setUpdatingSessionId] = useState<number | null>(
    null
  );
  const [isSyncingInbox, setIsSyncingInbox] = useState(false);

  const strategyOptions = useMemo(() => {
    return Array.from(new Set(sessions.map((s) => s.strategyCode))).sort();
  }, [sessions]);

  const versionOptions = useMemo(() => {
    const filtered = strategyFilter
      ? sessions.filter((s) => s.strategyCode === strategyFilter)
      : sessions;
    return Array.from(new Set(filtered.map((s) => s.versionTag))).sort();
  }, [sessions, strategyFilter]);

  const accountOptions = useMemo(() => {
    return Array.from(new Set(sessions.map((s) => s.accountName))).sort();
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return sessions.filter((s) => {
      if (strategyFilter && s.strategyCode !== strategyFilter) return false;
      if (versionFilter && s.versionTag !== versionFilter) return false;
      if (accountFilter && s.accountName !== accountFilter) return false;
      if (typeFilter === 'trades' && s.isZeroTradeDay) return false;
      if (typeFilter === 'zero' && !s.isZeroTradeDay) return false;
      if (dateFrom && s.sessionDate < dateFrom) return false;
      if (dateTo && s.sessionDate > dateTo) return false;
      if (q) {
        const haystack = [
          s.instrument,
          s.notes ?? '',
          s.strategyCode,
          s.accountName,
          s.versionTag,
          s.environment,
          s.sessionDate,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    sessions,
    strategyFilter,
    versionFilter,
    accountFilter,
    typeFilter,
    dateFrom,
    dateTo,
    searchText,
  ]);

  const visibleIds = useMemo(
    () => filteredSessions.map((s) => s.id),
    [filteredSessions]
  );

  const selectedVisibleCount = useMemo(
    () => visibleIds.filter((id) => selectedIds.includes(id)).length,
    [visibleIds, selectedIds]
  );

  const allVisibleSelected =
    visibleIds.length > 0 && selectedVisibleCount === visibleIds.length;

  function toggleSelectAllVisible() {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  function toggleRowSelection(id: number) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function resetFilters() {
    setStrategyFilter('');
    setVersionFilter('');
    setAccountFilter('');
    setTypeFilter('all');
    setDateFrom('');
    setDateTo('');
    setSearchText('');
  }

  async function handleDeleteIds(idsToDelete: number[]) {
    if (idsToDelete.length === 0) return;

    const targetRows = sessions.filter((s) => idsToDelete.includes(s.id));
    const totalCampaigns = targetRows.reduce(
      (acc, r) => acc + r.campaignCount,
      0
    );
    const msg =
      idsToDelete.length === 1
        ? `¿Eliminar esta sesión (${targetRows[0]?.sessionDate} · ${targetRows[0]?.strategyCode})? Se borrarán también ${totalCampaigns} campaña(s) y sus capturas asociadas.`
        : `¿Eliminar ${idsToDelete.length} sesiones seleccionadas? Se borrarán en cascada ${totalCampaigns} campaña(s) y sus capturas asociadas. Después podrás volver a cargar esos archivos.`;

    if (!confirm(msg)) return;

    setIsDeleting(true);
    try {
      const res = await fetch('/api/sessions', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: idsToDelete }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudieron eliminar las sesiones.');
      }

      setSelectedIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
      await onRefresh();
      onFeedback({
        type: 'success',
        text: `Eliminación completada: ${data.deletedSessions} sesión(es) y ${data.deletedCampaigns} campaña(s) borradas.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Error eliminando sesiones cargadas.',
      });
    } finally {
      setIsDeleting(false);
    }
  }

  async function handleChangeSessionVersion(
    sessionId: number,
    newVersionId: number
  ) {
    setUpdatingSessionId(sessionId);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ strategyVersionId: newVersionId }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo cambiar la versión.');
      }
      await onRefresh();
      onFeedback({
        type: 'success',
        text: 'Versión de la sesión actualizada correctamente.',
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Error al cambiar la versión de la sesión.',
      });
    } finally {
      setUpdatingSessionId(null);
    }
  }

  async function handleSyncInbox() {
    setIsSyncingInbox(true);
    try {
      const res = await fetch('/api/ingest/inbox', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error procesando carpeta inbox.');
      }
      const s = data.summary;
      await onRefresh();
      onFeedback({
        type: 'success',
        text:
          s.pendingFound === 0
            ? 'La carpeta inbox/ no tiene archivos .json pendientes.'
            : `Inbox procesado: ${s.processed} correcto(s), ${s.failed} con error (movidos a processed/ o failed/).`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error sincronizando inbox.',
      });
    } finally {
      setIsSyncingInbox(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Cajitas de Filtro */}
      <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Filter className="h-3.5 w-3.5 text-sky-400" />
            <span>
              Filtrar Sesiones Cargadas ({filteredSessions.length} de{' '}
              {sessions.length})
            </span>
          </div>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" />
            Limpiar filtros
          </button>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6">
          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Estrategia
            </label>
            <select
              value={strategyFilter}
              onChange={(e) => {
                setStrategyFilter(e.target.value);
                setVersionFilter('');
              }}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Todas</option>
              {strategyOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Versión
            </label>
            <select
              value={versionFilter}
              onChange={(e) => setVersionFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Todas</option>
              {versionOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Cuenta
            </label>
            <select
              value={accountFilter}
              onChange={(e) => setAccountFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Todas</option>
              {accountOptions.map((acc) => (
                <option key={acc} value={acc}>
                  {acc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Tipo
            </label>
            <select
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(e.target.value as 'all' | 'trades' | 'zero')
              }
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="all">Todas</option>
              <option value="trades">Con Trades</option>
              <option value="zero">Días $0.00</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Fecha Desde
            </label>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Fecha Hasta
            </label>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Buscar por nombre de archivo, instrumento (MES/ES), notas o entorno..."
            className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Barra de borrado múltiple */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs">
          <span className="font-medium text-rose-200">
            {selectedIds.length} sesión(es) seleccionada(s) para eliminar.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-slate-300 hover:bg-slate-800"
            >
              Deseleccionar
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => handleDeleteIds(selectedIds)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-1.5 font-semibold text-white transition hover:bg-rose-400 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {isDeleting
                ? 'Eliminando...'
                : `Eliminar seleccionadas (${selectedIds.length})`}
            </button>
          </div>
        </div>
      )}

      {/* Tabla */}
      {filteredSessions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-[#0f1624] p-10 text-center text-xs text-slate-400">
          {sessions.length === 0
            ? 'Todavía no hay sesiones cargadas en la base de datos.'
            : 'Ninguna sesión coincide con los filtros seleccionados.'}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0f1624]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
              <tr>
                <th className="w-10 px-3 py-3">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    aria-label="Seleccionar todas las sesiones visibles"
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-500"
                  />
                </th>
                <th className="px-3 py-3 font-medium">Fecha Sesión</th>
                <th className="px-3 py-3 font-medium">Fecha y Hora Carga</th>
                <th className="px-3 py-3 font-medium">Cuenta · Entorno</th>
                <th className="px-3 py-3 font-medium">Estrategia · Versión</th>
                <th className="px-3 py-3 font-medium">Instrumento</th>
                <th className="px-3 py-3 font-medium">Campañas / Patas</th>
                <th className="px-3 py-3 font-medium text-right">PnL Neto</th>
                <th className="px-3 py-3 font-medium">Archivo / Notas</th>
                <th className="px-3 py-3 text-right font-medium">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filteredSessions.map((s) => {
                const checked = selectedIds.includes(s.id);
                const stratObj = strategies.find((st) => st.id === s.strategyId);
                const versions = stratObj?.versions ?? [];

                return (
                  <tr
                    key={s.id}
                    className={`transition ${
                      checked ? 'bg-sky-500/10' : 'hover:bg-slate-800/35'
                    }`}
                  >
                    <td className="px-3 py-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRowSelection(s.id)}
                        aria-label={`Seleccionar sesión ${s.sessionDate}`}
                        className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-sky-500 focus:ring-sky-500"
                      />
                    </td>
                    <td className="px-3 py-3 font-mono font-semibold text-slate-100">
                      <div className="flex items-center gap-1.5">
                        <span>{s.sessionDate}</span>
                        {s.isZeroTradeDay && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-sans text-[10px] font-medium text-amber-300"
                            title="Sesión sin operaciones"
                          >
                            <CalendarOff className="h-3 w-3" />
                            $0.00
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-[11px] tabular-nums text-slate-400">
                      {formatUploadTimestamp(s.createdAt)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300">
                          {s.accountName}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {s.environment}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-200">
                          {s.strategyCode}
                        </span>
                        {versions.length > 1 ? (
                          <select
                            disabled={updatingSessionId === s.id}
                            value={s.strategyVersionId}
                            onChange={(e) =>
                              handleChangeSessionVersion(
                                s.id,
                                Number(e.target.value)
                              )
                            }
                            title="Cambiar versión de esta sesión"
                            className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[11px] text-slate-200 focus:border-sky-500 focus:outline-none"
                          >
                            {versions.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.versionTag}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="rounded bg-slate-800/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                            {s.versionTag}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-slate-300">{s.instrument}</td>
                    <td className="px-3 py-3 tabular-nums text-slate-300">
                      <div className="flex items-center gap-2">
                        <span>
                          {s.campaignCount} camp. ({s.legCount} patas)
                        </span>
                        {s.attachmentCount > 0 && (
                          <span
                            className="inline-flex items-center gap-0.5 rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-300"
                            title="Capturas adjuntas"
                          >
                            <Camera className="h-3 w-3" />
                            {s.attachmentCount}
                          </span>
                        )}
                      </div>
                    </td>
                    <td
                      className={`px-3 py-3 text-right font-semibold tabular-nums ${
                        s.netPnl > 0
                          ? 'text-emerald-400'
                          : s.netPnl < 0
                            ? 'text-rose-400'
                            : 'text-amber-300'
                      }`}
                    >
                      {formatMoney(s.netPnl, true)}
                    </td>
                    <td className="max-w-xs px-3 py-3 text-[11px] text-slate-400">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {s.sourceOrigin && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              s.sourceOrigin === 'NT8_HTTP'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : s.sourceOrigin === 'NT8_INBOX'
                                  ? 'bg-sky-500/15 text-sky-300'
                                  : 'bg-slate-700/70 text-slate-300'
                            }`}
                          >
                            {s.sourceOrigin === 'NT8_HTTP'
                              ? 'NT8 HTTP'
                              : s.sourceOrigin === 'NT8_INBOX'
                                ? 'NT8 Inbox'
                                : 'CSV'}
                          </span>
                        )}
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            s.isSealed
                              ? 'bg-slate-800 text-slate-400'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                          title={
                            s.runId
                              ? `RunId: ${s.runId}`
                              : undefined
                          }
                        >
                          {s.isSealed ? 'Sellada' : 'Abierta'}
                        </span>
                      </div>
                      <div className="mt-1 truncate" title={s.notes ?? ''}>
                        {s.notes || '—'}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteIds([s.id])}
                        className="rounded p-1.5 text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                        title="Eliminar esta sesión"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bloque discreto Opción C: Carpeta Inbox */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-800 bg-[#0f1624] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          <FolderSync className="h-4 w-4 shrink-0 text-sky-400" />
          <span>
            <strong className="text-slate-200">
              Puerta Telemetría JSON (Opción C):
            </strong>{' '}
            Endpoint <code className="text-sky-300">POST /api/ingest</code> y
            carpeta <code className="text-slate-300">DATA_DIR/inbox/</code>{' '}
            listos para sincronización automática desde C#.
          </span>
        </div>
        <button
          type="button"
          disabled={isSyncingInbox}
          onClick={handleSyncInbox}
          className="shrink-0 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
        >
          {isSyncingInbox ? 'Procesando inbox...' : 'Procesar archivos de inbox/'}
        </button>
      </div>
    </div>
  );
}
