'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CalendarOff,
  Check,
  FileText,
  Layers,
  Save,
  X,
} from 'lucide-react';

import type { TradeDirection, TradingEnvironment } from '@/db/schema';
import { MediaGallery, type AttachmentItem } from './MediaGallery';

interface SessionCampaignSummary {
  id: number;
  setupName: string;
  direction: TradeDirection;
  entryTime: string;
  exitTime: string;
  totalQty: number;
  netPnl: number;
  commission: number;
  maeMax: number;
  mfeMax: number;
}

interface SessionDetailPayload {
  id: number;
  sessionDate: string;
  instrument: string;
  environment: TradingEnvironment;
  isZeroTradeDay: boolean;
  notes: string | null;
  accountName: string;
  accountType: string;
  strategyCode: string;
  strategyDisplayName: string;
  versionTag: string;
  kpis: {
    campaignCount: number;
    winRate: number;
    profitFactorLabel: string;
    netPnl: number;
    commission: number;
    maeMax: number;
    mfeMax: number;
  };
  campaigns: SessionCampaignSummary[];
  attachments: AttachmentItem[];
}

interface SessionDetailModalProps {
  sessionId: number;
  onClose: () => void;
  onUpdated: () => void;
  onOpenCampaign?: (campaignId: number) => void;
}

const ENV_BADGE: Record<TradingEnvironment, string> = {
  LIVE: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
  PLAYBACK: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  SIM: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  BACKTEST: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
};

function formatMoney(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

export function SessionDetailModal({
  sessionId,
  onClose,
  onUpdated,
  onOpenCampaign,
}: SessionDetailModalProps) {
  const [detail, setDetail] = useState<SessionDetailPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const loadSession = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'No se pudo cargar el expediente del día.');
      }
      const s = json.session as SessionDetailPayload;
      setDetail(s);
      setNotes(s.notes ?? '');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error cargando sesión del día.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isLightboxOpen) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen, onClose]);

  async function handleSaveNotes() {
    setIsSaving(true);
    setError(null);
    setSaveFeedback(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Error guardando el comentario del día.');
      }
      setSaveFeedback('Comentario del día guardado.');
      onUpdated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar el comentario del día.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0f1624] shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 bg-[#0b111e] px-5 py-4">
          {detail ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <CalendarDays className="h-4 w-4 text-sky-400" />
                <h2 className="text-base font-semibold text-slate-100">
                  Expediente del Día · {detail.sessionDate}
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                    ENV_BADGE[detail.environment]
                  }`}
                >
                  {detail.accountName} · {detail.environment}
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-200">
                  {detail.strategyCode} ({detail.versionTag})
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-400">
                  {detail.instrument}
                </span>
                {detail.isZeroTradeDay && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                    <CalendarOff className="h-3 w-3" />
                    Día $0.00
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 tabular-nums">
                <span>Campañas: {detail.kpis.campaignCount}</span>
                <span>Win Rate: {detail.kpis.winRate.toFixed(1)}%</span>
                <span>Profit Factor: {detail.kpis.profitFactorLabel}</span>
                <span>
                  MAE Máx: ${detail.kpis.maeMax.toFixed(2)} · MFE Máx: $
                  {detail.kpis.mfeMax.toFixed(2)}
                </span>
                <span
                  className={`font-semibold ${
                    detail.kpis.netPnl >= 0
                      ? 'text-emerald-400'
                      : 'text-rose-400'
                  }`}
                >
                  PnL Neto: {formatMoney(detail.kpis.netPnl, true)}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-sm font-medium text-slate-200">
              Cargando expediente del día...
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            title="Cerrar (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cuerpo */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {saveFeedback && (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
              <Check className="h-3.5 w-3.5" />
              <span>{saveFeedback}</span>
            </div>
          )}

          {isLoading || !detail ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Cargando detalles de la sesión...
            </div>
          ) : (
            <>
              {/* 1. Galería de Gráfica(s) del Día */}
              <MediaGallery
                targetType="session"
                targetId={sessionId}
                attachments={detail.attachments}
                title="Gráfica(s) Generales del Día"
                onAdded={(att) => {
                  setDetail((prev) =>
                    prev
                      ? { ...prev, attachments: [...prev.attachments, att] }
                      : prev
                  );
                  onUpdated();
                }}
                onDeleted={(attId) => {
                  setDetail((prev) =>
                    prev
                      ? {
                          ...prev,
                          attachments: prev.attachments.filter(
                            (a) => a.id !== attId
                          ),
                        }
                      : prev
                  );
                  onUpdated();
                }}
                onNotify={setSaveFeedback}
                onError={setError}
                onLightboxStateChange={setIsLightboxOpen}
              />

              {/* 2. Comentario del Trader del Día */}
              <section className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <FileText className="h-3.5 w-3.5 text-amber-400" />
                  <span>Comentario del Trader del Día</span>
                </div>
                <textarea
                  rows={5}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Resumen general de la sesión: estructura del día (tendencia, rango, noticias), comportamiento de la estrategia, disciplina y aprendizajes..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </section>

              {/* 3. Campañas de la sesión (acceso rápido) */}
              {detail.campaigns.length > 0 && (
                <section className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Layers className="h-3.5 w-3.5 text-sky-400" />
                    <span>
                      Campañas del Día ({detail.campaigns.length}) — clic para
                      ver detalle
                    </span>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                        <tr>
                          <th className="px-3 py-2 font-medium">Hora</th>
                          <th className="px-3 py-2 font-medium">Setup</th>
                          <th className="px-3 py-2 font-medium">Dir.</th>
                          <th className="px-3 py-2 font-medium">Qty</th>
                          <th className="px-3 py-2 font-medium">MAE / MFE</th>
                          <th className="px-3 py-2 text-right font-medium">
                            PnL Neto
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {detail.campaigns.map((c) => (
                          <tr
                            key={c.id}
                            onClick={() => {
                              if (onOpenCampaign) {
                                onClose();
                                onOpenCampaign(c.id);
                              }
                            }}
                            className={`bg-slate-900/30 ${
                              onOpenCampaign
                                ? 'cursor-pointer hover:bg-slate-800/50'
                                : ''
                            }`}
                          >
                            <td className="px-3 py-2 font-mono text-slate-300">
                              {c.entryTime.replace('T', ' ')}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-100">
                              {c.setupName}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                  c.direction === 'LONG'
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-rose-500/15 text-rose-300'
                                }`}
                              >
                                {c.direction}
                              </span>
                            </td>
                            <td className="px-3 py-2 tabular-nums text-slate-300">
                              {c.totalQty}
                            </td>
                            <td className="px-3 py-2 tabular-nums text-slate-400">
                              ${c.maeMax.toFixed(2)} / ${c.mfeMax.toFixed(2)}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold tabular-nums ${
                                c.netPnl >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatMoney(c.netPnl, true)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-[#0b111e] px-5 py-3">
          <span className="text-[11px] text-slate-500">
            Sesión #{sessionId}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:bg-slate-800"
            >
              Cerrar
            </button>
            <button
              type="button"
              disabled={isSaving || isLoading || !detail}
              onClick={handleSaveNotes}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {isSaving ? 'Guardando...' : 'Guardar Comentario'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
