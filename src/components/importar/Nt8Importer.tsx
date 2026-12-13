'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarOff,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  History,
  Layers,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';

import type { TradingEnvironment } from '@/db/schema';
import type { AuditIncompleteDate } from '@/lib/analytics';
import type { AccountWithCount, StrategyWithVersions } from '@/lib/catalogs';
import type {
  ImportPreviewResponse,
  PreviewSessionBatch,
} from '@/lib/import-service';
import type { LoadedSessionSummary } from '@/lib/sessions-service';
import { LoadedSessionsPanel } from './LoadedSessionsPanel';

interface ZeroTradeSessionRow {
  id: number;
  sessionDate: string;
  instrument: string;
  environment: TradingEnvironment;
  notes: string | null;
  accountName: string;
  strategyCode: string;
  versionTag: string;
}

interface Nt8ImporterProps {
  accounts: AccountWithCount[];
  strategies: StrategyWithVersions[];
  initialZeroTradeSessions: ZeroTradeSessionRow[];
  initialLoadedSessions: LoadedSessionSummary[];
  initialAuditIncompleteDates?: AuditIncompleteDate[];
}

interface BatchOverrideState {
  strategyVersionId: number | null;
  customVersionTag: string;
  environment: TradingEnvironment;
  sessionNotes: string;
}

type ImporterTab = 'upload' | 'zero_day' | 'history';

function formatMoney(value: number) {
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

export function Nt8Importer({
  accounts,
  strategies,
  initialZeroTradeSessions,
  initialLoadedSessions,
  initialAuditIncompleteDates = [],
}: Nt8ImporterProps) {
  const [activeTab, setActiveTab] = useState<ImporterTab>('upload');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isCommitting, setIsCommitting] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [overrides, setOverrides] = useState<Record<string, BatchOverrideState>>(
    {}
  );
  const [expandedCampaigns, setExpandedCampaigns] = useState<
    Record<string, boolean>
  >({});
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Historial de sesiones cargadas
  const [loadedSessions, setLoadedSessions] = useState<LoadedSessionSummary[]>(
    initialLoadedSessions
  );

  // Estado formulario Día $0.00
  const [zeroAccountId, setZeroAccountId] = useState<string>(
    accounts[0] ? String(accounts[0].id) : ''
  );
  const [zeroStrategyId, setZeroStrategyId] = useState<string>(
    strategies[0] ? String(strategies[0].id) : ''
  );
  const [zeroVersionId, setZeroVersionId] = useState<string>(() => {
    const first = strategies[0];
    if (!first || first.versions.length === 0) return '';
    const active = first.versions.find((v) => v.isActive) ?? first.versions[0];
    return String(active.id);
  });
  const [zeroDate, setZeroDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [zeroInstrument, setZeroInstrument] = useState('MES 12-26');
  const [zeroEnv, setZeroEnv] = useState<TradingEnvironment>('PLAYBACK');
  const [zeroNotes, setZeroNotes] = useState('');
  const [zeroSessions, setZeroSessions] = useState<ZeroTradeSessionRow[]>(
    initialZeroTradeSessions
  );
  const [isSavingZero, setIsSavingZero] = useState(false);

  const selectedZeroStrategy = strategies.find(
    (s) => String(s.id) === zeroStrategyId
  );

  useEffect(() => {
    if (!selectedZeroStrategy) {
      setZeroVersionId('');
      return;
    }
    const active =
      selectedZeroStrategy.versions.find((v) => v.isActive) ??
      selectedZeroStrategy.versions[0];
    setZeroVersionId(active ? String(active.id) : '');
  }, [selectedZeroStrategy]);

  const refreshLoadedSessions = useCallback(async () => {
    const [sessRes, zeroRes] = await Promise.all([
      fetch('/api/sessions', { cache: 'no-store' }),
      fetch('/api/sessions/zero-trade', { cache: 'no-store' }),
    ]);
    if (sessRes.ok) {
      const data = await sessRes.json();
      setLoadedSessions(data.sessions ?? []);
    }
    if (zeroRes.ok) {
      const data = await zeroRes.json();
      setZeroSessions(data.sessions ?? []);
    }
  }, []);

  const processFiles = useCallback(async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) =>
      /\.(xlsx|xls|csv)$/i.test(f.name)
    );
    if (files.length === 0) {
      setFeedback({
        type: 'error',
        text: 'Selecciona archivos válidos (.xlsx, .xls o .csv) exportados de NinjaTrader 8.',
      });
      return;
    }

    setIsParsing(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      for (const file of files) {
        formData.append('files', file);
      }

      const res = await fetch('/api/import/preview', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error leyendo los archivos NT8.');
      }

      const previewData = data as ImportPreviewResponse;
      const initOverrides: Record<string, BatchOverrideState> = {};
      for (const batch of previewData.batches) {
        initOverrides[batch.groupKey] = {
          strategyVersionId: batch.defaultVersionId,
          customVersionTag: batch.defaultVersionId ? '' : 'v1.0',
          environment: batch.inferredEnvironment,
          sessionNotes: '',
        };
      }
      setOverrides(initOverrides);
      setExpandedCampaigns({});
      setPreview(previewData);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No se pudo procesar el archivo.',
      });
    } finally {
      setIsParsing(false);
    }
  }, []);

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      void processFiles(e.dataTransfer.files);
    }
  }

  function updateBatchOverride(
    groupKey: string,
    patch: Partial<BatchOverrideState>
  ) {
    setOverrides((prev) => ({
      ...prev,
      [groupKey]: {
        ...prev[groupKey],
        ...patch,
      },
    }));
  }

  function toggleCampaignExpand(uid: string) {
    setExpandedCampaigns((prev) => ({ ...prev, [uid]: !prev[uid] }));
  }

  async function handleCommitImport() {
    if (!preview || preview.summary.newCampaigns === 0) return;

    setIsCommitting(true);
    setFeedback(null);
    try {
      const batchesPayload = preview.batches
        .filter((b) => b.newCount > 0)
        .map((b) => {
          const ov = overrides[b.groupKey];
          return {
            fileName: b.fileName,
            accountName: b.accountName,
            strategyCode: b.strategyCode,
            instrument: b.instrument,
            sessionDate: b.sessionDate,
            environment: ov?.environment ?? b.inferredEnvironment,
            strategyVersionId: ov?.strategyVersionId ?? b.defaultVersionId,
            customVersionTag: ov?.customVersionTag || 'v1.0',
            sessionNotes:
              ov?.sessionNotes?.trim() || `Archivo: ${b.fileName}`,
            campaigns: b.campaigns.filter((c) => !c.isDuplicate),
          };
        });

      const res = await fetch('/api/import/commit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batches: batchesPayload }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Error guardando la importación.');
      }

      const s = data.summary;
      setPreview(null);
      await refreshLoadedSessions();
      setFeedback({
        type: 'success',
        text: `Importación completada: ${s.insertedCampaigns} campaña(s) (${s.insertedLegs} patas), PnL Neto ${formatMoney(
          s.insertedNetPnl
        )}. Duplicados omitidos: ${s.skippedDuplicates}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Error confirmando la importación.',
      });
    } finally {
      setIsCommitting(false);
    }
  }

  async function handleRegisterZeroTradeDay(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingZero(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/sessions/zero-trade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accountId: Number(zeroAccountId),
          strategyVersionId: Number(zeroVersionId),
          sessionDate: zeroDate,
          instrument: zeroInstrument,
          environment: zeroEnv,
          notes: zeroNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'No se pudo registrar el día $0.00.');
      }

      setZeroNotes('');
      await refreshLoadedSessions();
      setFeedback({
        type: 'success',
        text: `Día $0.00 registrado para ${zeroDate} (${zeroInstrument}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Error al registrar sesión sin trades.',
      });
    } finally {
      setIsSavingZero(false);
    }
  }

  async function handleDeleteZeroSession(id: number) {
    setFeedback(null);
    const res = await fetch(`/api/sessions/zero-trade?id=${id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await refreshLoadedSessions();
      setFeedback({ type: 'success', text: 'Sesión $0.00 eliminada.' });
    }
  }

  const hasEmptyUploadedFiles =
    preview !== null &&
    preview.batches.length === 0 &&
    preview.files.some((f) => f.totalRowsRead === 0);

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-6">
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">
          Carga Inteligente y Gestión de Sesiones NT8
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Importa tus reportes <code className="text-sky-300">.xlsx</code> /{' '}
          <code className="text-sky-300">.csv</code> de NinjaTrader 8, registra
          días corridos sin operaciones (<code className="text-amber-300">$0.00</code>)
          y administra el historial de cargas.
        </p>
      </div>

      {/* Pestañas limpias */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('upload')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'upload'
              ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <UploadCloud className="h-4 w-4" />
          Cargar Reporte Excel / CSV
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('zero_day')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'zero_day'
              ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <CalendarOff className="h-4 w-4" />
          Registrar Día $0.00 (Sin trades) ({zeroSessions.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'history'
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <History className="h-4 w-4" />
          Sesiones Cargadas ({loadedSessions.length})
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-75 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* PESTAÑA 1: CARGAR EXCEL / CSV (ANCHO COMPLETO LIMPIO) */}
      {activeTab === 'upload' && (
        <div className="space-y-6">
          {initialAuditIncompleteDates.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <span className="font-semibold">
                    Auditoría de sesiones ({initialAuditIncompleteDates.length}{' '}
                    fecha(s) incompleta(s)):
                  </span>{' '}
                  <span>
                    {initialAuditIncompleteDates
                      .slice(0, 3)
                      .map(
                        (a) =>
                          `${a.sessionDate} (falta ${a.missingStrategies.join(
                            ', '
                          )})`
                      )
                      .join(' · ')}
                    . ¿Falta cargar su Excel o registrar un Día $0.00?
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('zero_day')}
                className="shrink-0 rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 hover:bg-amber-500/30"
              >
                Registrar Día $0.00
              </button>
            </div>
          )}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed p-12 text-center transition ${
              isDragging
                ? 'border-sky-400 bg-sky-500/10'
                : 'border-slate-700 bg-[#0f1624] hover:border-sky-500/50 hover:bg-[#111a2b]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  void processFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <UploadCloud className="h-6 w-6" />
            </span>
            <p className="mt-3 text-sm font-medium text-slate-200">
              {isParsing
                ? 'Analizando reportes de NinjaTrader 8...'
                : 'Arrastra tus archivos .xlsx o .csv aquí, o haz clic para seleccionar'}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Detecta automáticamente Cuenta, Estrategia, Instrumento y Fecha
              desde el archivo. Soporta negativos{' '}
              <code className="text-slate-300">($18.80)</code>, fechas{' '}
              <code className="text-slate-300">OADate</code> y patas{' '}
              <code className="text-slate-300">_C1/_C2/_T1.._T4</code>.
            </p>
          </div>

          {hasEmptyUploadedFiles && (
            <div className="flex flex-col gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-200 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <div className="font-semibold">
                    El archivo analizado no contiene operaciones (0 filas).
                  </div>
                  <p className="mt-0.5 text-amber-200/80">
                    Si corresponde a una sesión corrida en la que la estrategia
                    no abrió entradas, regístralo en la pestaña{' '}
                    <strong>Registrar Día $0.00 (Sin trades)</strong>.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setActiveTab('zero_day');
                }}
                className="shrink-0 rounded-lg border border-amber-400/40 bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-100 hover:bg-amber-500/30"
              >
                Ir a Registrar Día $0.00
              </button>
            </div>
          )}

          {/* VISTA PREVIA */}
          {preview && preview.batches.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0f1624] p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                    <FileSpreadsheet className="h-4 w-4 text-sky-400" />
                    Vista Previa de Importación
                  </div>
                  <p className="text-xs text-slate-400">
                    {preview.summary.newCampaigns} campaña(s) nueva(s) ·{' '}
                    {preview.summary.duplicateCampaigns} duplicada(s) omitida(s) ·
                    PnL Neto nuevo:{' '}
                    <span
                      className={`font-semibold tabular-nums ${
                        preview.summary.newNetPnl >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {formatMoney(preview.summary.newNetPnl)}
                    </span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    disabled={isCommitting || preview.summary.newCampaigns === 0}
                    onClick={handleCommitImport}
                    className="inline-flex items-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isCommitting
                      ? 'Guardando...'
                      : `Confirmar e Importar (${preview.summary.newCampaigns})`}
                  </button>
                </div>
              </div>

              {preview.files.some((f) => f.warnings.length > 0) && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  {preview.files.flatMap((f) =>
                    f.warnings.map((w, i) => (
                      <div
                        key={`${f.fileName}-${i}`}
                        className="flex items-center gap-1.5"
                      >
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          [{f.fileName}] {w}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {preview.batches.map((batch: PreviewSessionBatch) => {
                const ov = overrides[batch.groupKey];
                const versions = batch.matchedStrategy?.versions ?? [];

                return (
                  <div
                    key={batch.groupKey}
                    className="rounded-xl border border-slate-800 bg-[#0f1624] p-5 space-y-4"
                  >
                    <div className="flex flex-col gap-3 border-b border-slate-800 pb-4 sm:flex-row sm:items-start sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-slate-100">
                            {batch.strategyCode}
                          </span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-sky-300">
                            {batch.accountName}
                          </span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                            {batch.instrument}
                          </span>
                          <span className="font-mono text-xs text-slate-400">
                            {batch.sessionDate}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-slate-500">
                          Archivo: {batch.fileName} ·{' '}
                          {!batch.matchedAccount &&
                            'Cuenta nueva (se auto-creará) · '}
                          {!batch.matchedStrategy &&
                            'Estrategia nueva (se auto-creará)'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {batch.isSessionLocked && (
                          <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-medium text-amber-300 ring-1 ring-amber-500/35">
                            Sesión bloqueada
                          </span>
                        )}
                        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                          {batch.newCount} nuevas
                        </span>
                        {batch.duplicateCount > 0 && (
                          <span className="rounded-full bg-slate-700/60 px-2.5 py-0.5 text-slate-300">
                            {batch.duplicateCount} duplicadas
                          </span>
                        )}
                      </div>
                    </div>

                    {batch.isSessionLocked && batch.sessionLockReason && (
                      <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                        {batch.sessionLockReason}
                      </div>
                    )}

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Versión de Estrategia
                        </label>
                        {versions.length > 0 ? (
                          <select
                            value={ov?.strategyVersionId ?? ''}
                            onChange={(e) =>
                              updateBatchOverride(batch.groupKey, {
                                strategyVersionId: Number(e.target.value),
                              })
                            }
                            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                          >
                            {versions.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.versionTag} {v.isActive ? '(Activa)' : ''}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            value={ov?.customVersionTag ?? 'v1.0'}
                            onChange={(e) =>
                              updateBatchOverride(batch.groupKey, {
                                strategyVersionId: null,
                                customVersionTag: e.target.value,
                              })
                            }
                            placeholder="v1.0"
                            className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
                          />
                        )}
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Entorno
                        </label>
                        <select
                          value={ov?.environment ?? batch.inferredEnvironment}
                          onChange={(e) =>
                            updateBatchOverride(batch.groupKey, {
                              environment: e.target.value as TradingEnvironment,
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                        >
                          <option value="PLAYBACK">PLAYBACK</option>
                          <option value="SIM">SIM</option>
                          <option value="LIVE">LIVE</option>
                          <option value="BACKTEST">BACKTEST</option>
                        </select>
                      </div>

                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-400">
                          Notas de sesión (opcional)
                        </label>
                        <input
                          value={ov?.sessionNotes ?? ''}
                          onChange={(e) =>
                            updateBatchOverride(batch.groupKey, {
                              sessionNotes: e.target.value,
                            })
                          }
                          placeholder={`Por defecto: Archivo: ${batch.fileName}`}
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="overflow-x-auto rounded-lg border border-slate-800">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                          <tr>
                            <th className="px-3 py-2 font-medium">
                              Campaña / Setup
                            </th>
                            <th className="px-3 py-2 font-medium">Dir.</th>
                            <th className="px-3 py-2 font-medium">Entrada</th>
                            <th className="px-3 py-2 font-medium">
                              Qty / Patas
                            </th>
                            <th className="px-3 py-2 font-medium">
                              MAE / MFE Máx
                            </th>
                            <th className="px-3 py-2 font-medium text-right">
                              PnL Neto
                            </th>
                            <th className="px-3 py-2 font-medium text-right">
                              Estado
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {batch.campaigns.map((camp) => (
                            <FragmentCampaignRow
                              key={camp.externalUid}
                              camp={camp}
                              isOpen={!!expandedCampaigns[camp.externalUid]}
                              onToggle={() =>
                                toggleCampaignExpand(camp.externalUid)
                              }
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <p className="text-[11px] text-slate-500">
                      Regla de exposición: MAE Máx y MFE Máx de cada campaña
                      corresponden al máximo observado entre sus patas.
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 2: REGISTRAR DÍA $0.00 (SIN TRADES) */}
      {activeTab === 'zero_day' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={handleRegisterZeroTradeDay}
            className="rounded-xl border border-slate-800 bg-[#0f1624] p-6 space-y-4"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 ring-1 ring-amber-500/30">
                <CalendarOff className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Registrar día $0.00 (Sin trades)
                </h2>
                <p className="text-xs text-slate-400">
                  Registra sesiones corridas en las que la estrategia no abrió
                  operaciones (ej. mercado lateral o bloqueado por filtros).
                </p>
              </div>
            </div>

            {accounts.length === 0 || strategies.length === 0 ? (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                Crea al menos una Cuenta y una Estrategia con Versión en{' '}
                <strong>Catálogos</strong> para registrar días $0.00.
              </p>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Cuenta
                    </label>
                    <select
                      required
                      value={zeroAccountId}
                      onChange={(e) => setZeroAccountId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      {accounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name} ({a.accountType})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Entorno
                    </label>
                    <select
                      value={zeroEnv}
                      onChange={(e) =>
                        setZeroEnv(e.target.value as TradingEnvironment)
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      <option value="PLAYBACK">PLAYBACK</option>
                      <option value="SIM">SIM</option>
                      <option value="LIVE">LIVE</option>
                      <option value="BACKTEST">BACKTEST</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Estrategia
                    </label>
                    <select
                      required
                      value={zeroStrategyId}
                      onChange={(e) => setZeroStrategyId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      {strategies.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.codeName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Versión
                    </label>
                    <select
                      required
                      value={zeroVersionId}
                      onChange={(e) => setZeroVersionId(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    >
                      {(selectedZeroStrategy?.versions ?? []).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.versionTag} {v.isActive ? '(Activa)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Fecha sesión
                    </label>
                    <input
                      type="date"
                      required
                      value={zeroDate}
                      onChange={(e) => setZeroDate(e.target.value)}
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Instrumento
                    </label>
                    <input
                      required
                      value={zeroInstrument}
                      onChange={(e) => setZeroInstrument(e.target.value)}
                      placeholder="MES 12-26"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Notas (opcional)
                    </label>
                    <input
                      value={zeroNotes}
                      onChange={(e) => setZeroNotes(e.target.value)}
                      placeholder="Mercado lateral, filtro EMA bloqueó entradas..."
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSavingZero || !zeroVersionId}
                  className="w-full rounded-lg border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-50"
                >
                  {isSavingZero
                    ? 'Registrando...'
                    : 'Registrar día $0.00 (Sin trades)'}
                </button>
              </>
            )}
          </form>

          <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-6 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Días $0.00 registrados ({zeroSessions.length})
            </h3>
            {zeroSessions.length === 0 ? (
              <p className="text-xs text-slate-500">
                Aún no hay días sin trades registrados.
              </p>
            ) : (
              <div className="max-h-96 space-y-2 overflow-y-auto pr-1">
                {zeroSessions.map((zs) => (
                  <div
                    key={zs.id}
                    className="flex items-start justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-200">
                          {zs.sessionDate}
                        </span>
                        <span className="text-sky-300">{zs.accountName}</span>
                        <span className="text-slate-400">
                          · {zs.instrument} · {zs.environment}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {zs.strategyCode} ({zs.versionTag})
                      </p>
                      {zs.notes && (
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          {zs.notes}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteZeroSession(zs.id)}
                      className="rounded p-1.5 text-rose-400 hover:bg-rose-500/10"
                      title="Eliminar registro $0.00"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PESTAÑA 3: HISTORIAL DE SESIONES CARGADAS */}
      {activeTab === 'history' && (
        <LoadedSessionsPanel
          sessions={loadedSessions}
          strategies={strategies}
          onRefresh={refreshLoadedSessions}
          onFeedback={setFeedback}
        />
      )}
    </div>
  );
}

function FragmentCampaignRow({
  camp,
  isOpen,
  onToggle,
}: {
  camp: PreviewSessionBatch['campaigns'][number];
  isOpen: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        onClick={onToggle}
        className={`cursor-pointer transition ${
          camp.isDuplicate
            ? 'opacity-55 hover:bg-slate-800/30'
            : 'hover:bg-slate-800/40'
        }`}
      >
        <td className="px-3 py-2.5 font-medium text-slate-200">
          <div className="flex items-center gap-1.5">
            {isOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            )}
            <span>{camp.setupName}</span>
          </div>
        </td>
        <td className="px-3 py-2.5">
          <span
            className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-semibold ${
              camp.direction === 'LONG'
                ? 'bg-emerald-500/15 text-emerald-300'
                : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            {camp.direction}
          </span>
        </td>
        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-300">
          {camp.entryTime.replace('T', ' ')}
        </td>
        <td className="px-3 py-2.5 tabular-nums text-slate-300">
          <span className="inline-flex items-center gap-1">
            <Layers className="h-3 w-3 text-slate-400" />
            {camp.totalQty} ({camp.legs.length}{' '}
            {camp.legs.length === 1 ? 'pata' : 'patas'})
          </span>
        </td>
        <td className="px-3 py-2.5 tabular-nums text-[11px] text-slate-400">
          ${camp.maeMax.toFixed(2)} / ${camp.mfeMax.toFixed(2)}
        </td>
        <td
          className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
            camp.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {formatMoney(camp.netPnl)}
        </td>
        <td className="px-3 py-2.5 text-right">
          {camp.isDuplicate ? (
            <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
              Duplicada
            </span>
          ) : (
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
              Nueva
            </span>
          )}
        </td>
      </tr>

      {isOpen && (
        <tr className="bg-[#090d16]/70">
          <td colSpan={7} className="px-6 py-2.5">
            <div className="space-y-1 text-[11px]">
              <div className="font-medium text-slate-400">
                Detalle de patas ({camp.legs.length}):
              </div>
              {camp.legs.map((leg, i) => (
                <div
                  key={`${leg.externalUid}-${i}`}
                  className="grid grid-cols-6 gap-2 rounded border border-slate-800/80 bg-slate-900/60 px-2.5 py-1.5 text-slate-300"
                >
                  <span className="font-mono text-sky-300">{leg.entryName}</span>
                  <span className="text-slate-400">{leg.exitName}</span>
                  <span className="tabular-nums">
                    {leg.entryPrice} → {leg.exitPrice}
                  </span>
                  <span className="tabular-nums text-slate-400">
                    Qty {leg.qty} · {leg.bars} barras
                  </span>
                  <span className="tabular-nums text-slate-400">
                    MAE ${leg.mae.toFixed(2)} / MFE ${leg.mfe.toFixed(2)}
                  </span>
                  <span
                    className={`text-right font-semibold tabular-nums ${
                      leg.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {formatMoney(leg.netPnl)}
                  </span>
                </div>
              ))}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
