'use client';

import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileText,
  Layers,
  Loader2,
  Plus,
  Save,
  Tag,
  X,
} from 'lucide-react';

import type { TradeDirection, TradingEnvironment } from '@/db/schema';
import { copyOrDownloadFichaHd } from '@/lib/ficha-hd-canvas';
import { MediaGallery, type AttachmentItem } from './MediaGallery';

interface CampaignLegDetail {
  id: number;
  entryName: string;
  exitName: string;
  qty: number;
  entryPrice: number;
  exitPrice: number;
  entryTime: string;
  exitTime: string;
  netPnl: number;
  commission: number;
  bars: number;
  mae: number;
  mfe: number;
}

interface CampaignDetailPayload {
  id: number;
  sessionId: number;
  externalUid: string;
  setupName: string;
  direction: TradeDirection;
  entryTime: string;
  exitTime: string;
  totalQty: number;
  grossPnl: number;
  commission: number;
  netPnl: number;
  maeMax: number;
  mfeMax: number;
  rawLog: string | null;
  traderNotes: string | null;
  sessionDate: string;
  instrument: string;
  environment: TradingEnvironment;
  accountName: string;
  accountType: string;
  strategyCode: string;
  strategyDisplayName: string;
  versionTag: string;
  tags: string[];
  telemetry: Record<string, unknown> | null;
  legs: CampaignLegDetail[];
  attachments: AttachmentItem[];
}

interface TradeDetailModalProps {
  campaignId: number;
  onClose: () => void;
  onUpdated: () => void;
}

const QUICK_TAGS = ['tendencia', 'choppy', 'regla-ok', 'revisar'] as const;

const HIGHLIGHT_REGEX =
  /(\[[A-Z0-9_ .-]+\]|Profundidad|Sep EMA200|Pend EMA200|TEMA9 Slope|AbortoCuna|BE GLOBAL|Stop loss|Profit target|Upper35)/gi;

function formatMoney(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

function getTokenBadgeClass(token: string): string {
  const lower = token.toLowerCase();
  if (lower.startsWith('[')) {
    return 'rounded bg-amber-500/15 px-1 text-amber-300 font-semibold';
  }
  if (lower.includes('aborto') || lower.includes('stop loss')) {
    return 'rounded bg-rose-500/20 px-1 text-rose-300 font-semibold';
  }
  if (lower.includes('be global') || lower.includes('profit target')) {
    return 'rounded bg-emerald-500/20 px-1 text-emerald-300 font-semibold';
  }
  return 'rounded bg-sky-500/20 px-1 text-sky-300 font-semibold';
}

function HighlightedNt8Log({ logText }: { logText: string }) {
  const lines = logText.split(/\r?\n/);

  return (
    <div className="max-h-[420px] overflow-y-auto rounded-lg border border-slate-800 bg-[#090d16] p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-slate-300">
      {lines.map((line, lineIdx) => {
        const parts = line.split(HIGHLIGHT_REGEX);
        return (
          <div key={lineIdx} className="whitespace-pre-wrap break-words py-0.5">
            {parts.map((part, partIdx) => {
              if (!part) return null;
              if (HIGHLIGHT_REGEX.test(part)) {
                HIGHLIGHT_REGEX.lastIndex = 0;
                return (
                  <span key={partIdx} className={getTokenBadgeClass(part)}>
                    {part}
                  </span>
                );
              }
              HIGHLIGHT_REGEX.lastIndex = 0;
              return <Fragment key={partIdx}>{part}</Fragment>;
            })}
          </div>
        );
      })}
    </div>
  );
}

export function TradeDetailModal({
  campaignId,
  onClose,
  onUpdated,
}: TradeDetailModalProps) {
  const [detail, setDetail] = useState<CampaignDetailPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [rawLog, setRawLog] = useState('');
  const [traderNotes, setTraderNotes] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState('');
  const [logMode, setLogMode] = useState<'formatted' | 'edit'>('formatted');

  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingFicha, setIsGeneratingFicha] = useState(false);
  const [fichaCopied, setFichaCopied] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const loadDetail = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        cache: 'no-store',
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'No se pudo cargar el expediente.');
      }
      const c = json.campaign as CampaignDetailPayload;
      setDetail(c);
      setRawLog(c.rawLog ?? '');
      setTraderNotes(c.traderNotes ?? '');
      setTags(c.tags ?? []);
      setAvailableTags(Array.isArray(json.availableTags) ? json.availableTags : []);
      setLogMode(c.rawLog && c.rawLog.trim() ? 'formatted' : 'edit');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error cargando el expediente.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !isLightboxOpen) {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen, onClose]);

  function toggleTag(tag: string) {
    setTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  }

  function handleAddCustomTag(overrideTag?: string) {
    const clean = (overrideTag ?? customTagInput)
      .trim()
      .replace(/^#+/, '')
      .toLowerCase();
    if (!clean) return;
    if (!tags.includes(clean)) {
      setTags((prev) => [...prev, clean]);
    }
    if (!availableTags.includes(clean)) {
      setAvailableTags((prev) => [...prev, clean].sort());
    }
    setCustomTagInput('');
  }

  async function handleSaveCampaign() {
    setIsSaving(true);
    setError(null);
    setSaveFeedback(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawLog,
          traderNotes,
          tags,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Error guardando cambios.');
      }
      setSaveFeedback('Expediente actualizado.');
      onUpdated();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Error guardando el expediente.'
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function handleCopyFichaHd() {
    if (!detail) return;
    setIsGeneratingFicha(true);
    setError(null);
    setSaveFeedback(null);
    setFichaCopied(false);

    try {
      const outcome = await copyOrDownloadFichaHd({
        campaignId: detail.id,
        externalUid: detail.externalUid,
        setupName: detail.setupName,
        direction: detail.direction,
        entryTime: detail.entryTime,
        exitTime: detail.exitTime,
        totalQty: detail.totalQty,
        commission: detail.commission,
        netPnl: detail.netPnl,
        maeMax: detail.maeMax,
        mfeMax: detail.mfeMax,
        accountName: detail.accountName,
        environment: detail.environment,
        strategyCode: detail.strategyCode,
        versionTag: detail.versionTag,
        instrument: detail.instrument,
        tags,
        telemetry: detail.telemetry,
        legs: detail.legs,
        attachments: detail.attachments,
        rawLog,
        traderNotes,
      });

      if (outcome === 'copied') {
        setFichaCopied(true);
        setSaveFeedback('¡Ficha HD copiada! Pega con Ctrl+V');
        setTimeout(() => setFichaCopied(false), 3500);
      } else {
        setSaveFeedback(
          'Portapapeles bloqueado: Ficha HD descargada como archivo PNG.'
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Error generando la imagen PNG de Ficha HD.'
      );
    } finally {
      setIsGeneratingFicha(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-[92vw] max-w-[1440px] flex-col overflow-hidden rounded-2xl border border-slate-700 bg-[#0f1624] shadow-2xl">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 bg-[#0b111e] px-6 py-4">
          {detail ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-100">
                  Expediente · {detail.setupName}
                </h2>
                <span
                  className={`rounded px-2.5 py-0.5 text-xs font-semibold ${
                    detail.direction === 'LONG'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {detail.direction}
                </span>
                <span className="rounded bg-slate-800 px-2.5 py-0.5 text-xs text-sky-300">
                  {detail.accountName}
                </span>
                <span className="rounded bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
                  {detail.strategyCode} ({detail.versionTag})
                </span>
                <span className="rounded bg-slate-800 px-2.5 py-0.5 text-xs text-slate-400">
                  {detail.instrument}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-sm text-slate-400 tabular-nums">
                <span>
                  {detail.entryTime.replace('T', ' ')} →{' '}
                  {detail.exitTime.replace('T', ' ')}
                </span>
                <span>Qty: {detail.totalQty}</span>
                <span>Comisión: ${detail.commission.toFixed(2)}</span>
                <span>
                  MAE Máx: ${detail.maeMax.toFixed(2)} · MFE Máx: $
                  {detail.mfeMax.toFixed(2)}
                </span>
                <span
                  className={`font-bold ${
                    detail.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  PnL Neto: {formatMoney(detail.netPnl, true)}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-sm font-medium text-slate-200">
              Cargando expediente...
            </div>
          )}

          <div className="flex shrink-0 items-center gap-2.5">
            <button
              type="button"
              disabled={isGeneratingFicha || isLoading || !detail}
              onClick={() => void handleCopyFichaHd()}
              className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                fichaCopied
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'border border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
              }`}
              title="Genera una imagen PNG HD completa (1600px) del trade y la copia al portapapeles"
            >
              {isGeneratingFicha ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Generando...</span>
                </>
              ) : fichaCopied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-400" />
                  <span>¡Ficha HD copiada! Pega con Ctrl+V</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4 text-sky-400" />
                  <span>Copiar Ficha HD</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              title="Cerrar (Esc)"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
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
              Cargando detalles de la campaña...
            </div>
          ) : (
            <>
              {/* 1. Tabla de Patas */}
              <section className="space-y-2">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Layers className="h-3.5 w-3.5 text-sky-400" />
                  <span>Patas Ejecutadas ({detail.legs.length})</span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-800 bg-slate-900/70 text-slate-400">
                      <tr>
                        <th className="px-3 py-2 font-medium">Entrada</th>
                        <th className="px-3 py-2 font-medium">Salida</th>
                        <th className="px-3 py-2 font-medium">Qty</th>
                        <th className="px-3 py-2 font-medium">Precios</th>
                        <th className="px-3 py-2 font-medium">Barras</th>
                        <th className="px-3 py-2 font-medium">MAE / MFE</th>
                        <th className="px-3 py-2 font-medium">Com.</th>
                        <th className="px-3 py-2 text-right font-medium">
                          PnL Neto
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {detail.legs.map((leg) => (
                        <tr key={leg.id} className="bg-slate-900/30">
                          <td className="px-3 py-2 font-mono text-sky-300">
                            {leg.entryName}
                          </td>
                          <td className="px-3 py-2 text-slate-200">
                            {leg.exitName}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-300">
                            {leg.qty}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-300">
                            {leg.entryPrice} → {leg.exitPrice}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-400">
                            {leg.bars}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-400">
                            ${leg.mae.toFixed(2)} / ${leg.mfe.toFixed(2)}
                          </td>
                          <td className="px-3 py-2 tabular-nums text-slate-400">
                            ${leg.commission.toFixed(2)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-semibold tabular-nums ${
                              leg.netPnl >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
                            }`}
                          >
                            {formatMoney(leg.netPnl, true)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 2. Galería compartida Ctrl+V */}
              <MediaGallery
                targetType="campaign"
                targetId={campaignId}
                attachments={detail.attachments}
                title="Capturas de Gráfica"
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

              {/* 3. Visor / Editor de Log y Radiografía NT8 */}
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <FileText className="h-3.5 w-3.5 text-amber-400" />
                    <span>Log / Radiografía NinjaTrader 8</span>
                  </div>

                  <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setLogMode('formatted')}
                      className={`rounded-md px-2.5 py-1 font-medium transition ${
                        logMode === 'formatted'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Vista Resaltada
                    </button>
                    <button
                      type="button"
                      onClick={() => setLogMode('edit')}
                      className={`rounded-md px-2.5 py-1 font-medium transition ${
                        logMode === 'edit'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Editar / Pegar Log
                    </button>
                  </div>
                </div>

                {detail.telemetry && Object.keys(detail.telemetry).length > 0 && (
                  <div className="flex flex-wrap gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                    {Object.entries(detail.telemetry).map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded bg-[#090d16] px-2.5 py-1 text-[11px] ring-1 ring-slate-800"
                      >
                        <span className="text-slate-400">{k}: </span>
                        <span className="font-mono font-semibold text-sky-300">
                          {String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {logMode === 'formatted' ? (
                  rawLog.trim() ? (
                    <HighlightedNt8Log logText={rawLog} />
                  ) : (
                    <div
                      onClick={() => setLogMode('edit')}
                      className="cursor-pointer rounded-lg border border-dashed border-slate-800 p-4 text-center text-xs text-slate-500 hover:border-slate-700 hover:text-slate-300"
                    >
                      Sin log NT8 registrado. Haz clic aquí para pegar la salida
                      del Output Window.
                    </div>
                  )
                ) : (
                  <textarea
                    rows={10}
                    value={rawLog}
                    onChange={(e) => setRawLog(e.target.value)}
                    placeholder="Pega aquí la salida del Output Window de NinjaTrader 8 (ej. Profundidad, Sep EMA200, Pend EMA200, TEMA9 Slope, AbortoCuna, BE GLOBAL...)"
                    className="w-full rounded-lg border border-slate-700 bg-[#090d16] p-3.5 font-mono text-xs sm:text-[13px] leading-relaxed text-slate-200 focus:border-sky-500 focus:outline-none"
                  />
                )}
              </section>

              {/* 4. Etiquetas rápidas y Notas del Trader */}
              <section className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    <Tag className="h-3.5 w-3.5 text-emerald-400" />
                    <span>Etiquetas</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_TAGS.map((qt) => {
                      const active = tags.includes(qt);
                      return (
                        <button
                          key={qt}
                          type="button"
                          onClick={() => toggleTag(qt)}
                          className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                            active
                              ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                              : 'border border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          #{qt}
                        </button>
                      );
                    })}
                    {Array.from(new Set([...availableTags, ...tags]))
                      .filter(
                        (t) => !(QUICK_TAGS as readonly string[]).includes(t)
                      )
                      .sort()
                      .map((custom) => {
                        const active = tags.includes(custom);
                        return (
                          <button
                            key={custom}
                            type="button"
                            onClick={() => toggleTag(custom)}
                            className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                              active
                                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                                : 'border border-dashed border-slate-700 bg-slate-900/70 text-slate-400 hover:border-sky-500/40 hover:text-sky-200'
                            }`}
                            title={
                              active
                                ? 'Clic para quitar de este trade'
                                : 'Etiqueta usada en otros trades · Clic para aplicar'
                            }
                          >
                            #{custom} {active ? '×' : '+'}
                          </button>
                        );
                      })}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <div className="flex gap-2">
                      <input
                        list="nt8-available-tags"
                        value={customTagInput}
                        onChange={(e) => setCustomTagInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomTag();
                          }
                        }}
                        placeholder="Etiqueta personalizada (autocompleta existentes)..."
                        className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                      />
                      <datalist id="nt8-available-tags">
                        {Array.from(new Set([...QUICK_TAGS, ...availableTags]))
                          .sort()
                          .map((t) => (
                            <option key={t} value={t} />
                          ))}
                      </datalist>
                      <button
                        type="button"
                        onClick={() => handleAddCustomTag()}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Añadir
                      </button>
                    </div>

                    {customTagInput.trim().length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {Array.from(new Set([...QUICK_TAGS, ...availableTags]))
                          .filter(
                            (t) =>
                              t.includes(
                                customTagInput
                                  .trim()
                                  .replace(/^#+/, '')
                                  .toLowerCase()
                              ) && !tags.includes(t)
                          )
                          .slice(0, 6)
                          .map((sug) => (
                            <button
                              key={sug}
                              type="button"
                              onClick={() => handleAddCustomTag(sug)}
                              className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-sky-300 hover:bg-sky-500/20"
                            >
                              Usar #{sug}
                            </button>
                          ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Notas del Trader
                  </label>
                  <textarea
                    rows={6}
                    value={traderNotes}
                    onChange={(e) => setTraderNotes(e.target.value)}
                    placeholder="Observaciones de ejecución, psicología, contexto de volumen o ajustes para la siguiente versión..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 p-3.5 text-sm leading-relaxed text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-800 bg-[#0b111e] px-5 py-3">
          <span className="text-[11px] text-slate-500">
            UID: {detail?.externalUid.slice(0, 16) ?? '...'}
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
              onClick={handleSaveCampaign}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {isSaving ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
