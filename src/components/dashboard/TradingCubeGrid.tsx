'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getSortedRowModel,
  type ColumnDef,
  type ExpandedState,
  type SortingState,
  useReactTable,
} from '@tanstack/react-table';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  Camera,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  FileText,
  Layers,
  Maximize2,
  Minimize2,
  StickyNote,
} from 'lucide-react';

import type {
  AnalyticsCampaignRow,
  AuditIncompleteDate,
  CubeGroupRow,
  TimeGranularity,
  TimePeriodRow,
} from '@/lib/analytics';
import {
  buildDynamicPivotTree,
  PIVOT_DIMENSION_LABELS,
  type PivotDimensionKey,
  type PivotTreeNode,
} from '@/lib/pivot-cube';

export type CubeViewMode = 'campaigns' | 'pivot';

interface TradingCubeGridProps {
  campaigns: AnalyticsCampaignRow[];
  cubes: {
    byDate: CubeGroupRow[];
    timePeriods: {
      weekly: TimePeriodRow[];
      monthly: TimePeriodRow[];
      quarterly: TimePeriodRow[];
      semiannual: TimePeriodRow[];
      yearly: TimePeriodRow[];
    };
    byStrategyVersion: CubeGroupRow[];
    byExitName: CubeGroupRow[];
    byHourBlock: CubeGroupRow[];
    byTag: CubeGroupRow[];
  };
  auditIncompleteDates?: AuditIncompleteDate[];
  isExpanded: boolean;
  hasActiveSubModal?: boolean;
  onToggleExpand: () => void;
  onCampaignDoubleClick: (campaign: AnalyticsCampaignRow) => void;
  onSessionDoubleClick: (sessionId: number) => void;
}

const QUICK_PRESETS: Array<{
  id: 'campaigns' | PivotDimensionKey;
  label: string;
}> = [
  { id: 'campaigns', label: 'Campañas (Expandible)' },
  { id: 'time', label: 'Por Tiempo' },
  { id: 'strategy_version', label: 'Por Estrategia + Versión' },
  { id: 'exit_name', label: 'Por Motivo de Salida' },
  { id: 'hour_block', label: 'Por Hora del Día' },
  { id: 'tag', label: 'Por Etiqueta' },
];

const PIVOT_DIMENSION_KEYS: PivotDimensionKey[] = [
  'time',
  'strategy_version',
  'account',
  'setup',
  'direction',
  'exit_name',
  'hour_block',
  'tag',
];

const TIME_GRANULARITY_OPTIONS: Array<{ id: TimeGranularity; label: string }> = [
  { id: 'yearly', label: 'Anual' },
  { id: 'semiannual', label: 'Semestral' },
  { id: 'quarterly', label: 'Trimestral (Q)' },
  { id: 'monthly', label: 'Mensual' },
  { id: 'weekly', label: 'Semanal' },
  { id: 'daily', label: 'Diaria' },
];

function formatMoney(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

const campaignColumnHelper = createColumnHelper<AnalyticsCampaignRow>();
const pivotColumnHelper = createColumnHelper<PivotTreeNode>();

export function TradingCubeGrid({
  campaigns,
  cubes,
  auditIncompleteDates = [],
  isExpanded,
  hasActiveSubModal = false,
  onToggleExpand,
  onCampaignDoubleClick,
  onSessionDoubleClick,
}: TradingCubeGridProps) {
  const [viewMode, setViewMode] = useState<CubeViewMode>('campaigns');
  const [pivotLevels, setPivotLevels] = useState<PivotDimensionKey[]>(['time']);
  const [timeGranularity, setTimeGranularity] =
    useState<TimeGranularity>('daily');

  useEffect(() => {
    if (!isExpanded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hasActiveSubModal) {
        onToggleExpand();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExpanded, hasActiveSubModal, onToggleExpand]);

  const usesTimeDimension = pivotLevels.includes('time');

  const pivotTreeData = useMemo(() => {
    if (viewMode !== 'pivot') return [];
    return buildDynamicPivotTree({
      levels: pivotLevels,
      timeGranularity,
      campaigns,
      dailyRows: cubes.byDate,
    });
  }, [viewMode, pivotLevels, timeGranularity, campaigns, cubes.byDate]);

  const handleSelectQuickPreset = (id: 'campaigns' | PivotDimensionKey) => {
    if (id === 'campaigns') {
      setViewMode('campaigns');
      return;
    }
    setViewMode('pivot');
    setPivotLevels([id]);
  };

  const handleLevel1Change = (nextDim: PivotDimensionKey) => {
    setPivotLevels((prev) => {
      const rest = prev.slice(1).filter((d) => d !== nextDim);
      return [nextDim, ...rest];
    });
  };

  const handleLevel2Change = (val: string) => {
    setPivotLevels((prev) => {
      const l1 = prev[0] ?? 'time';
      if (!val) return [l1];
      const l2 = val as PivotDimensionKey;
      const l3 = prev[2] && prev[2] !== l1 && prev[2] !== l2 ? [prev[2]] : [];
      return [l1, l2, ...l3];
    });
  };

  const handleLevel3Change = (val: string) => {
    setPivotLevels((prev) => {
      const l1 = prev[0] ?? 'time';
      const l2 = prev[1];
      if (!l2) return [l1];
      if (!val) return [l1, l2];
      return [l1, l2, val as PivotDimensionKey];
    });
  };

  const handleSwapLevel1And2 = () => {
    setPivotLevels((prev) => {
      if (prev.length < 2) return prev;
      return [prev[1], prev[0], ...prev.slice(2)];
    });
  };

  const level1 = pivotLevels[0] ?? 'time';
  const level2 = pivotLevels[1] ?? '';
  const level3 = pivotLevels[2] ?? '';

  const pivotSummaryPath = pivotLevels
    .map((d) =>
      d === 'time'
        ? `Tiempo (${TIME_GRANULARITY_OPTIONS.find((t) => t.id === timeGranularity)?.label ?? timeGranularity})`
        : PIVOT_DIMENSION_LABELS[d]
    )
    .join(' → ');

  const sectionContent = (
    <section
      onClick={isExpanded ? (e) => e.stopPropagation() : undefined}
      className={
        isExpanded
          ? 'flex h-[88vh] w-[95vw] max-w-[2200px] flex-col gap-4 rounded-2xl border border-slate-700 bg-[#0f1624] p-6 shadow-2xl'
          : 'space-y-4 rounded-xl border border-slate-800 bg-[#0f1624] p-5'
      }
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Grilla y Cubo Analítico
          </h2>
          <p className="text-sm text-slate-400">
            {viewMode === 'campaigns'
              ? 'Lista de Campañas consolidadas. Expande para ver patas (_C1/_T1) o haz doble clic en una fila para abrir el Expediente.'
              : pivotLevels.length === 1 && pivotLevels[0] === 'time'
                ? 'Jerarquía temporal estricta (Anual → Semestral → Trimestral → Mensual → Semanal → Diaria). Haz doble clic en una sesión diaria para abrir el Expediente del Día.'
                : `Cubo dinámico combinado (${pivotSummaryPath}). Haz clic en una fila para desplegar sus subniveles.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {QUICK_PRESETS.map((opt) => {
            const isActive =
              opt.id === 'campaigns'
                ? viewMode === 'campaigns'
                : viewMode === 'pivot' &&
                  pivotLevels.length === 1 &&
                  pivotLevels[0] === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectQuickPreset(opt.id)}
                className={`rounded-lg px-3.5 py-2 text-sm font-medium transition ${
                  isActive
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                    : 'border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={onToggleExpand}
            title={
              isExpanded
                ? 'Contraer tabla y volver al dashboard (Esc)'
                : 'Maximizar tabla a pantalla completa (95vw x 88vh)'
            }
            className={`ml-1 inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-semibold transition ${
              isExpanded
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30'
                : 'border border-slate-700 bg-slate-800/80 text-slate-200 hover:border-sky-500/40 hover:text-sky-300'
            }`}
          >
            {isExpanded ? (
              <>
                <Minimize2 className="h-4 w-4" />
                <span>Volver (Esc)</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-4 w-4" />
                <span>Expandir tabla</span>
              </>
            )}
          </button>
        </div>
      </div>

      {viewMode === 'pivot' && (
        <div className="space-y-2.5 rounded-xl border border-slate-800/90 bg-slate-900/45 p-3.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
              <Layers className="h-3.5 w-3.5" />
              Cubo Dinámico:
            </span>

            <div className="flex items-center gap-1.5">
              <label className="text-xs font-medium text-slate-400">
                Nivel 1
              </label>
              <select
                value={level1}
                onChange={(e) =>
                  handleLevel1Change(e.target.value as PivotDimensionKey)
                }
                className="rounded-lg border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-sky-500"
              >
                {PIVOT_DIMENSION_KEYS.map((dim) => (
                  <option key={dim} value={dim}>
                    {PIVOT_DIMENSION_LABELS[dim]}
                  </option>
                ))}
              </select>
            </div>

            {level2 && (
              <button
                type="button"
                onClick={handleSwapLevel1And2}
                title="Invertir Nivel 1 y Nivel 2"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-xs font-medium text-slate-300 transition hover:border-sky-500/40 hover:text-sky-300"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Invertir</span>
              </button>
            )}

            <div className="flex items-center gap-1.5">
              <label className="text-xs font-medium text-slate-400">
                Nivel 2
              </label>
              <select
                value={level2}
                onChange={(e) => handleLevel2Change(e.target.value)}
                className="rounded-lg border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-sky-500"
              >
                <option value="">(Ninguno)</option>
                {PIVOT_DIMENSION_KEYS.filter((d) => d !== level1).map((dim) => (
                  <option key={dim} value={dim}>
                    {PIVOT_DIMENSION_LABELS[dim]}
                  </option>
                ))}
              </select>
            </div>

            {level2 && (
              <div className="flex items-center gap-1.5">
                <label className="text-xs font-medium text-slate-400">
                  Nivel 3
                </label>
                <select
                  value={level3}
                  onChange={(e) => handleLevel3Change(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-[#0b0f19] px-2.5 py-1.5 text-sm text-slate-100 outline-none focus:border-sky-500"
                >
                  <option value="">(Ninguno)</option>
                  {PIVOT_DIMENSION_KEYS.filter(
                    (d) => d !== level1 && d !== level2
                  ).map((dim) => (
                    <option key={dim} value={dim}>
                      {PIVOT_DIMENSION_LABELS[dim]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {usesTimeDimension && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2.5">
              <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Granularidad de Tiempo:
              </span>
              {TIME_GRANULARITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTimeGranularity(opt.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    timeGranularity === opt.id
                      ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {viewMode === 'pivot' &&
        usesTimeDimension &&
        auditIncompleteDates.length > 0 && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div>
              <span className="font-semibold">
                Auditoría de sesiones ({auditIncompleteDates.length} fecha(s)
                incompleta(s)):
              </span>{' '}
              <span className="text-amber-100/90">
                {auditIncompleteDates
                  .slice(0, 3)
                  .map(
                    (a) =>
                      `${a.sessionDate} (falta ${a.missingStrategies.join(', ')})`
                  )
                  .join(' · ')}
                {auditIncompleteDates.length > 3
                  ? ` · y ${auditIncompleteDates.length - 3} más`
                  : ''}
                . Recuerda cargar su reporte o registrar su Día $0.00 en Carga
                NT8.
              </span>
            </div>
          </div>
        )}

      {viewMode === 'campaigns' ? (
        <CampaignsTable
          data={campaigns}
          isExpanded={isExpanded}
          onCampaignDoubleClick={onCampaignDoubleClick}
        />
      ) : (
        <PivotTreeTable
          key={`${pivotLevels.join('-')}-${timeGranularity}`}
          data={pivotTreeData}
          levels={pivotLevels}
          timeGranularity={timeGranularity}
          isExpanded={isExpanded}
          onSessionDoubleClick={onSessionDoubleClick}
        />
      )}
    </section>
  );

  if (isExpanded) {
    return (
      <div
        onClick={() => {
          if (!hasActiveSubModal) onToggleExpand();
        }}
        className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-3 backdrop-blur-sm sm:p-5"
      >
        {sectionContent}
      </div>
    );
  }

  return sectionContent;
}

function CampaignsTable({
  data,
  isExpanded,
  onCampaignDoubleClick,
}: {
  data: AnalyticsCampaignRow[];
  isExpanded: boolean;
  onCampaignDoubleClick: (campaign: AnalyticsCampaignRow) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'entryTime', desc: true },
  ]);
  const [expanded, setExpanded] = useState<ExpandedState>({});

  const columns = useMemo(
    () => [
      campaignColumnHelper.display({
        id: 'expander',
        header: () => null,
        cell: ({ row }) =>
          row.getCanExpand() ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                row.toggleExpanded();
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
              title="Ver patas de la campaña"
            >
              {row.getIsExpanded() ? (
                <ChevronDown className={isExpanded ? 'h-5 w-5' : 'h-4 w-4'} />
              ) : (
                <ChevronRight className={isExpanded ? 'h-5 w-5' : 'h-4 w-4'} />
              )}
            </button>
          ) : null,
      }),
      campaignColumnHelper.accessor('entryTime', {
        header: 'Fecha / Entrada',
        cell: (info) => (
          <div
            className={`font-mono text-slate-200 ${
              isExpanded ? 'text-[15px]' : 'text-sm'
            }`}
          >
            {info.getValue().replace('T', ' ')}
          </div>
        ),
      }),
      campaignColumnHelper.accessor('accountName', {
        header: 'Cuenta',
        cell: (info) => (
          <span
            className={`rounded bg-slate-800 font-medium text-sky-300 ${
              isExpanded ? 'px-2.5 py-1 text-sm' : 'px-2 py-0.5 text-xs'
            }`}
          >
            {info.getValue()}
          </span>
        ),
      }),
      campaignColumnHelper.accessor('strategyCode', {
        header: 'Estrategia · Ver.',
        cell: ({ row }) => (
          <div>
            <span
              className={`font-medium text-slate-200 ${
                isExpanded ? 'text-base' : 'text-sm'
              }`}
            >
              {row.original.strategyCode}
            </span>
            <span
              className={`ml-2 rounded bg-slate-800/80 px-2 py-0.5 font-mono text-slate-300 ${
                isExpanded ? 'text-sm' : 'text-xs'
              }`}
            >
              {row.original.versionTag}
            </span>
          </div>
        ),
      }),
      campaignColumnHelper.accessor('setupName', {
        header: 'Setup',
        cell: ({ row }) => (
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-100">
                {row.original.setupName}
              </span>
              <span
                className={`rounded px-2 py-0.5 text-xs font-semibold ${
                  row.original.direction === 'LONG'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {row.original.direction}
              </span>
            </div>
            {row.original.tags.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {row.original.tags.slice(0, 3).map((t) => (
                  <span
                    key={t}
                    className="rounded bg-sky-500/10 px-2 py-0.5 text-xs text-sky-300"
                  >
                    #{t}
                  </span>
                ))}
                {row.original.tags.length > 3 && (
                  <span className="text-xs text-slate-400">
                    +{row.original.tags.length - 3}
                  </span>
                )}
              </div>
            )}
          </div>
        ),
      }),
      campaignColumnHelper.accessor('totalQty', {
        header: 'Qty / Patas',
        cell: ({ row }) => (
          <span className="inline-flex items-center gap-1.5 tabular-nums text-slate-300">
            <Layers
              className={`${
                isExpanded ? 'h-4 w-4' : 'h-4 w-4'
              } text-slate-500`}
            />
            {row.original.totalQty} ({row.original.legs.length})
          </span>
        ),
      }),
      campaignColumnHelper.accessor('maeMax', {
        header: 'MAE / MFE',
        cell: ({ row }) => (
          <span
            className={`tabular-nums text-slate-300 ${
              isExpanded ? 'text-[15px]' : 'text-sm'
            }`}
          >
            ${row.original.maeMax.toFixed(2)} / ${row.original.mfeMax.toFixed(2)}
          </span>
        ),
      }),
      campaignColumnHelper.accessor('commission', {
        header: 'Comisión',
        cell: (info) => (
          <span className="tabular-nums text-slate-400">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      campaignColumnHelper.accessor('netPnl', {
        header: 'PnL Neto',
        cell: (info) => {
          const v = info.getValue();
          return (
            <span
              className={`font-bold tabular-nums ${
                v >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(v, true)}
            </span>
          );
        },
      }),
      campaignColumnHelper.display({
        id: 'evidence',
        header: 'Evidencia',
        cell: ({ row }) => (
          <div className="flex items-center justify-end gap-1.5 text-slate-400">
            {row.original.attachmentsCount > 0 && (
              <span
                className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-xs text-sky-300"
                title="Capturas adjuntas"
              >
                <Camera className="h-3.5 w-3.5" />
                {row.original.attachmentsCount}
              </span>
            )}
            {row.original.hasRawLog && (
              <span
                className="inline-flex items-center rounded bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300"
                title="Log / Radiografía NT8 guardado"
              >
                <FileText className="h-3.5 w-3.5" />
              </span>
            )}
            {row.original.hasNotes && (
              <span
                className="inline-flex items-center rounded bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300"
                title="Nota del trader guardada"
              >
                <StickyNote className="h-3.5 w-3.5" />
              </span>
            )}
          </div>
        ),
      }),
    ],
    [isExpanded]
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, expanded },
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    getRowCanExpand: (row) => row.original.legs.length > 0,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
  });

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
        No hay campañas que coincidan con los filtros actuales.
      </div>
    );
  }

  return (
    <div
      className={`overflow-x-auto overflow-y-auto rounded-lg border border-slate-800 ${
        isExpanded ? 'min-h-0 flex-1' : 'max-h-[580px]'
      }`}
    >
      <table
        className={`w-full text-left ${isExpanded ? 'text-base' : 'text-sm'}`}
      >
        <thead
          className={`sticky top-0 z-10 border-b border-slate-800 bg-[#0d1422] text-slate-300 shadow-[0_1px_0_0_#1e293b] ${
            isExpanded ? 'text-sm' : 'text-[13px]'
          }`}
        >
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => {
                const canSort = header.column.getCanSort();
                return (
                  <th
                    key={header.id}
                    onClick={
                      canSort
                        ? header.column.getToggleSortingHandler()
                        : undefined
                    }
                    className={`font-semibold ${
                      isExpanded ? 'px-4 py-3.5' : 'px-3.5 py-3'
                    } ${
                      canSort
                        ? 'cursor-pointer select-none hover:text-white'
                        : ''
                    }`}
                  >
                    <div className="inline-flex items-center gap-1.5">
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                      {canSort && <ArrowUpDown className="h-3.5 w-3.5 opacity-55" />}
                    </div>
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-slate-800/70">
          {table.getRowModel().rows.map((row) => (
            <Fragment key={row.id}>
              <tr
                onDoubleClick={() => onCampaignDoubleClick(row.original)}
                className="cursor-pointer transition hover:bg-slate-800/45"
                title="Doble clic para abrir Expediente del Trade"
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={isExpanded ? 'px-4 py-3.5' : 'px-3.5 py-3'}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>

              {row.getIsExpanded() && (
                <tr className="bg-[#090d16]/75">
                  <td colSpan={row.getVisibleCells().length} className="px-6 py-3">
                    <div className="space-y-2">
                      <div className="text-xs font-medium text-slate-400">
                        Patas ejecutadas ({row.original.legs.length}):
                      </div>
                      <div className="grid gap-1.5">
                        {row.original.legs.map((leg) => (
                          <div
                            key={leg.id}
                            className={`grid grid-cols-2 gap-2 rounded border border-slate-800 bg-slate-900/60 px-3.5 py-2 sm:grid-cols-6 ${
                              isExpanded ? 'text-sm' : 'text-xs'
                            }`}
                          >
                            <span className="font-mono text-sky-300">
                              {leg.entryName}
                            </span>
                            <span className="text-slate-300">{leg.exitName}</span>
                            <span className="tabular-nums text-slate-300">
                              {leg.entryPrice} → {leg.exitPrice}
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums text-slate-400">
                              <Clock className="h-3.5 w-3.5" />
                              {leg.bars} barras · Qty {leg.qty}
                            </span>
                            <span className="tabular-nums text-slate-400">
                              MAE ${leg.mae.toFixed(2)} / MFE $
                              {leg.mfe.toFixed(2)}
                            </span>
                            <span
                              className={`text-right font-semibold tabular-nums ${
                                leg.netPnl >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              {formatMoney(leg.netPnl, true)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PivotTreeTable({
  data,
  levels,
  timeGranularity,
  isExpanded,
  onSessionDoubleClick,
}: {
  data: PivotTreeNode[];
  levels: PivotDimensionKey[];
  timeGranularity: TimeGranularity;
  isExpanded: boolean;
  onSessionDoubleClick: (sessionId: number) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [expanded, setExpanded] = useState<ExpandedState>({});

  useEffect(() => {
    setExpanded({});
  }, [levels, timeGranularity]);

  const hasNestedChildren = useMemo(
    () => data.some((node) => node.children.length > 0),
    [data]
  );

  const primaryDimensionLabel =
    levels.length === 1 && levels[0] === 'time'
      ? `Período (${TIME_GRANULARITY_OPTIONS.find((t) => t.id === timeGranularity)?.label ?? timeGranularity})`
      : levels.map((d) => PIVOT_DIMENSION_LABELS[d]).join(' → ');

  const columns = useMemo<ColumnDef<PivotTreeNode, any>[]>(
    () => [
      pivotColumnHelper.accessor('label', {
        header: primaryDimensionLabel,
        cell: ({ row }) => {
          const item = row.original;
          const canExpand = row.getCanExpand();
          const paddingLeftPx = row.depth * 22;

          return (
            <div
              className="flex items-start gap-2"
              style={{ paddingLeft: `${paddingLeftPx}px` }}
            >
              <button
                type="button"
                disabled={!canExpand}
                onClick={(e) => {
                  e.stopPropagation();
                  if (canExpand) row.toggleExpanded();
                }}
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded transition ${
                  canExpand
                    ? 'text-slate-300 hover:bg-slate-800 hover:text-sky-300'
                    : 'cursor-default text-slate-700'
                }`}
                aria-label="Expandir subnivel"
              >
                {canExpand ? (
                  row.getIsExpanded() ? (
                    <ChevronDown className="h-4 w-4 text-sky-400" />
                  ) : (
                    <ChevronRight className="h-4 w-4" />
                  )
                ) : (
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
                )}
              </button>

              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-slate-800/90 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                    {item.levelBadge}
                  </span>
                  <span className="font-semibold text-slate-100">
                    {item.label}
                  </span>
                  {item.isZeroTradeDay && (
                    <span className="rounded bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-300">
                      $0.00
                    </span>
                  )}
                </div>

                {(item.accountName || item.strategyCode || item.subLabel) && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                    {item.accountName && (
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-sky-300">
                        {item.accountName} · {item.environment}
                      </span>
                    )}
                    {item.strategyCode && (
                      <span className="text-slate-300">
                        {item.strategyCode}
                        {item.versionTag ? (
                          <span className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-slate-400">
                            {item.versionTag}
                          </span>
                        ) : null}
                      </span>
                    )}
                    {item.instrument && (
                      <span className="text-slate-500">{item.instrument}</span>
                    )}
                    {!item.accountName && item.subLabel && (
                      <span>{item.subLabel}</span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        },
      }),
      pivotColumnHelper.accessor('activeDays', {
        header: 'Días Activos / $0.00',
        cell: ({ row }) => {
          if (row.original.isLegLevel) {
            return <span className="text-slate-500">—</span>;
          }
          return (
            <span className="tabular-nums text-slate-300">
              {row.original.activeDays}{' '}
              <span className="text-slate-500">/</span>{' '}
              <span className="text-amber-300">
                {row.original.zeroTradeDays}
              </span>
            </span>
          );
        },
      }),
      pivotColumnHelper.accessor('count', {
        header: 'Campañas / Patas',
        cell: ({ row }) => (
          <span className="tabular-nums text-slate-200">
            {row.original.count}{' '}
            <span className="text-xs text-slate-500">
              {row.original.isLegLevel ? 'patas' : 'camp.'}
            </span>
          </span>
        ),
      }),
      pivotColumnHelper.accessor('winRate', {
        header: 'Win %',
        cell: (info) => (
          <span className="tabular-nums text-slate-200">
            {info.getValue().toFixed(1)}%
          </span>
        ),
      }),
      pivotColumnHelper.accessor('profitFactorLabel', {
        header: 'Profit Factor',
        cell: (info) => (
          <span className="tabular-nums text-slate-200">{info.getValue()}</span>
        ),
      }),
      pivotColumnHelper.accessor('netPnl', {
        header: 'PnL Neto',
        cell: (info) => {
          const v = info.getValue();
          return (
            <span
              className={`font-bold tabular-nums ${
                v > 0
                  ? 'text-emerald-400'
                  : v < 0
                    ? 'text-rose-400'
                    : 'text-amber-300'
              }`}
            >
              {formatMoney(v, true)}
            </span>
          );
        },
      }),
      pivotColumnHelper.accessor('commission', {
        header: 'Comisión',
        cell: (info) => (
          <span className="tabular-nums text-slate-400">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      pivotColumnHelper.accessor('maeMax', {
        header: 'MAE Máx',
        cell: (info) => (
          <span className="tabular-nums text-slate-300">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      pivotColumnHelper.accessor('mfeMax', {
        header: 'MFE Máx',
        cell: (info) => (
          <span className="tabular-nums text-slate-300">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      pivotColumnHelper.display({
        id: 'sessionEvidence',
        header: 'Evidencia',
        cell: ({ row }) => {
          const item = row.original;
          if (!item.sessionId && !item.missingStrategies?.length) {
            return <span className="text-slate-600">—</span>;
          }
          return (
            <div className="flex items-center justify-end gap-1.5">
              {(item.attachmentsCount ?? 0) > 0 && (
                <span
                  className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-xs text-sky-300"
                  title="Gráficas del día adjuntas"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {item.attachmentsCount}
                </span>
              )}
              {item.hasNotes && (
                <span
                  className="inline-flex items-center rounded bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300"
                  title="Comentario del día guardado"
                >
                  <StickyNote className="h-3.5 w-3.5" />
                </span>
              )}
              {item.missingStrategies && item.missingStrategies.length > 0 && (
                <span
                  className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300"
                  title={`Falta cargar o registrar Día $0.00 de: ${item.missingStrategies.join(', ')}`}
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                </span>
              )}
              {item.sessionId &&
                (item.attachmentsCount ?? 0) === 0 &&
                !item.hasNotes && (
                  <span className="text-xs text-slate-500">Sin notas</span>
                )}
            </div>
          );
        },
      }),
    ],
    [primaryDimensionLabel]
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, expanded },
    onSortingChange: setSorting,
    onExpandedChange: setExpanded,
    getSubRows: (row) => row.children,
    getRowCanExpand: (row) => row.original.children.length > 0,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
  });

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
        No hay datos suficientes para esta combinación del cubo.
      </div>
    );
  }

  const allExpanded = table.getIsAllRowsExpanded();

  return (
    <div
      className={
        isExpanded ? 'flex min-h-0 flex-1 flex-col gap-2.5' : 'space-y-2.5'
      }
    >
      {hasNestedChildren && (
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>
            Haz clic en una fila padre para desplegar el siguiente nivel (o en
            una sesión diaria con doble clic para abrir su Expediente).
          </span>
          <button
            type="button"
            onClick={() => table.toggleAllRowsExpanded(!allExpanded)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900/70 px-2.5 py-1 text-xs font-medium text-slate-300 transition hover:border-sky-500/40 hover:text-sky-300"
          >
            {allExpanded ? (
              <>
                <ChevronsDownUp className="h-3.5 w-3.5" />
                <span>Contraer todo</span>
              </>
            ) : (
              <>
                <ChevronsUpDown className="h-3.5 w-3.5" />
                <span>Expandir todo</span>
              </>
            )}
          </button>
        </div>
      )}

      <div
        className={`overflow-x-auto overflow-y-auto rounded-lg border border-slate-800 ${
          isExpanded ? 'min-h-0 flex-1' : 'max-h-[580px]'
        }`}
      >
        <table
          className={`w-full text-left ${isExpanded ? 'text-base' : 'text-sm'}`}
        >
          <thead
            className={`sticky top-0 z-10 border-b border-slate-800 bg-[#0d1422] text-slate-300 shadow-[0_1px_0_0_#1e293b] ${
              isExpanded ? 'text-sm' : 'text-[13px]'
            }`}
          >
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  return (
                    <th
                      key={header.id}
                      onClick={
                        canSort
                          ? header.column.getToggleSortingHandler()
                          : undefined
                      }
                      className={`font-semibold ${
                        isExpanded ? 'px-4 py-3.5' : 'px-3.5 py-3'
                      } ${
                        canSort
                          ? 'cursor-pointer select-none hover:text-white'
                          : ''
                      }`}
                    >
                      <div className="inline-flex items-center gap-1.5">
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                        {canSort && <ArrowUpDown className="h-3.5 w-3.5 opacity-55" />}
                      </div>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {table.getRowModel().rows.map((row) => {
              const canExpand = row.getCanExpand();
              const sessionId = row.original.sessionId;
              const isSubRow = row.depth > 0;

              return (
                <tr
                  key={row.id}
                  onClick={() => {
                    if (canExpand) row.toggleExpanded();
                  }}
                  onDoubleClick={() => {
                    if (sessionId) {
                      onSessionDoubleClick(sessionId);
                    }
                  }}
                  className={`transition ${
                    isSubRow ? 'bg-[#0b111d]/80' : ''
                  } ${
                    canExpand || sessionId
                      ? 'cursor-pointer hover:bg-slate-800/45'
                      : ''
                  }`}
                  title={
                    sessionId
                      ? 'Doble clic para abrir Expediente del Día (gráficas y comentario)'
                      : canExpand
                        ? 'Clic para expandir / contraer subnivel'
                        : undefined
                  }
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className={isExpanded ? 'px-4 py-3.5' : 'px-3.5 py-3'}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
