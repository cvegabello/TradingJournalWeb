'use client';

import { Fragment, useMemo, useState } from 'react';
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
  ArrowUpDown,
  Camera,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Layers,
  Maximize2,
  Minimize2,
} from 'lucide-react';

import type { AnalyticsCampaignRow, CubeGroupRow } from '@/lib/analytics';

export type CubeDimension =
  | 'campaigns'
  | 'date'
  | 'strategy_version'
  | 'exit_name'
  | 'hour_block'
  | 'tag';

interface TradingCubeGridProps {
  campaigns: AnalyticsCampaignRow[];
  cubes: {
    byDate: CubeGroupRow[];
    byStrategyVersion: CubeGroupRow[];
    byExitName: CubeGroupRow[];
    byHourBlock: CubeGroupRow[];
    byTag: CubeGroupRow[];
  };
  isExpanded: boolean;
  onToggleExpand: () => void;
  onCampaignDoubleClick: (campaign: AnalyticsCampaignRow) => void;
  onSessionDoubleClick: (sessionId: number) => void;
}

const DIMENSION_OPTIONS: Array<{ id: CubeDimension; label: string }> = [
  { id: 'campaigns', label: 'Campañas (Expandible)' },
  { id: 'date', label: 'Por Fecha' },
  { id: 'strategy_version', label: 'Por Estrategia + Versión' },
  { id: 'exit_name', label: 'Por Motivo de Salida' },
  { id: 'hour_block', label: 'Por Hora del Día' },
  { id: 'tag', label: 'Por Etiqueta' },
];

function formatMoney(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

const campaignColumnHelper = createColumnHelper<AnalyticsCampaignRow>();
const cubeColumnHelper = createColumnHelper<CubeGroupRow>();

export function TradingCubeGrid({
  campaigns,
  cubes,
  isExpanded,
  onToggleExpand,
  onCampaignDoubleClick,
  onSessionDoubleClick,
}: TradingCubeGridProps) {
  const [dimension, setDimension] = useState<CubeDimension>('campaigns');

  return (
    <section className="rounded-xl border border-slate-800 bg-[#0f1624] p-4 sm:p-5 space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            Grilla y Cubo Analítico
          </h2>
          <p className="text-xs text-slate-400">
            {dimension === 'campaigns'
              ? 'Lista de Campañas consolidadas. Expande para ver patas (_C1/_T1) o haz doble clic en una fila para abrir el Expediente.'
              : dimension === 'date'
                ? 'Sesiones por Día (diferenciadas por Cuenta, Entorno y Estrategia). Haz doble clic en cualquier fila para subir gráficas y comentarios del día.'
                : dimension === 'exit_name'
                  ? 'Agrupación a nivel de patas por motivo de salida (Exit name).'
                  : dimension === 'tag'
                    ? 'Comparativa por Etiqueta (#tag). Una campaña con varias etiquetas participa en cada grupo.'
                    : 'Totales agregados por la dimensión seleccionada.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {DIMENSION_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDimension(opt.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                dimension === opt.id
                  ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                  : 'border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
              }`}
            >
              {opt.label}
            </button>
          ))}

          <button
            type="button"
            onClick={onToggleExpand}
            title={
              isExpanded
                ? 'Contraer tabla y volver a mostrar gráficas'
                : 'Expandir tabla ocultando gráficas para mejor lectura'
            }
            className={`ml-1 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              isExpanded
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30'
                : 'border border-slate-700 bg-slate-800/80 text-slate-200 hover:border-sky-500/40 hover:text-sky-300'
            }`}
          >
            {isExpanded ? (
              <>
                <Minimize2 className="h-3.5 w-3.5" />
                <span>Ver gráficas</span>
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5" />
                <span>Expandir tabla</span>
              </>
            )}
          </button>
        </div>
      </div>

      {dimension === 'campaigns' ? (
        <CampaignsTable
          data={campaigns}
          isExpanded={isExpanded}
          onCampaignDoubleClick={onCampaignDoubleClick}
        />
      ) : (
        <GroupedCubeTable
          dimension={dimension}
          isExpanded={isExpanded}
          onSessionDoubleClick={onSessionDoubleClick}
          data={
            dimension === 'date'
              ? cubes.byDate
              : dimension === 'strategy_version'
                ? cubes.byStrategyVersion
                : dimension === 'exit_name'
                  ? cubes.byExitName
                  : dimension === 'tag'
                    ? cubes.byTag
                    : cubes.byHourBlock
          }
        />
      )}
    </section>
  );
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
              className="rounded p-0.5 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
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
              isExpanded ? 'text-[15px]' : 'text-[13px]'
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
                isExpanded ? 'text-base' : 'text-[13px]'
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
                className={`rounded px-2 py-0.5 font-semibold ${
                  isExpanded ? 'text-xs' : 'text-[11px]'
                } ${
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
                    className={`rounded bg-sky-500/10 px-1.5 py-0.5 text-sky-300 ${
                      isExpanded ? 'text-[11px]' : 'text-[10px]'
                    }`}
                  >
                    #{t}
                  </span>
                ))}
                {row.original.tags.length > 3 && (
                  <span className="text-[10px] text-slate-400">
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
                isExpanded ? 'h-4 w-4' : 'h-3.5 w-3.5'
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
              isExpanded ? 'text-[15px]' : 'text-xs'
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
                title="Log NT8 guardado"
              >
                <FileText className="h-3.5 w-3.5" />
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
        isExpanded ? 'max-h-[calc(100vh-290px)] min-h-[380px]' : 'max-h-[540px]'
      }`}
    >
      <table
        className={`w-full text-left ${isExpanded ? 'text-base' : 'text-[13px]'}`}
      >
        <thead
          className={`sticky top-0 z-10 border-b border-slate-800 bg-[#0d1422] text-slate-300 shadow-[0_1px_0_0_#1e293b] ${
            isExpanded ? 'text-sm' : 'text-xs'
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
                      isExpanded ? 'px-4 py-3.5' : 'px-3 py-2.5'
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
                    className={isExpanded ? 'px-4 py-3.5' : 'px-3 py-2.5'}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>

              {row.getIsExpanded() && (
                <tr className="bg-[#090d16]/75">
                  <td colSpan={row.getVisibleCells().length} className="px-6 py-3">
                    <div className="space-y-2">
                      <div
                        className={`font-medium text-slate-400 ${
                          isExpanded ? 'text-sm' : 'text-xs'
                        }`}
                      >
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

function GroupedCubeTable({
  dimension,
  isExpanded,
  onSessionDoubleClick,
  data,
}: {
  dimension: Exclude<CubeDimension, 'campaigns'>;
  isExpanded: boolean;
  onSessionDoubleClick: (sessionId: number) => void;
  data: CubeGroupRow[];
}) {
  const [sorting, setSorting] = useState<SortingState>([]);

  const dimTitle =
    dimension === 'date'
      ? 'Fecha'
      : dimension === 'strategy_version'
        ? 'Estrategia + Versión'
        : dimension === 'exit_name'
          ? 'Motivo de Salida (Exit name)'
          : dimension === 'tag'
            ? 'Etiqueta (Tag)'
            : 'Franja Horaria';

  const countTitle = dimension === 'exit_name' ? 'Patas' : 'Campañas';

  const columns = useMemo(() => {
    const baseCols: ColumnDef<CubeGroupRow, any>[] = [
      cubeColumnHelper.accessor('label', {
        header: dimTitle,
        cell: ({ row }) => (
          <div className="flex flex-wrap items-center gap-2">
            {dimension === 'tag' && row.original.key !== '__untagged__' ? (
              <span
                className={`rounded-full bg-sky-500/15 px-2.5 py-0.5 font-semibold text-sky-300 ring-1 ring-sky-500/30 ${
                  isExpanded ? 'text-sm' : 'text-xs'
                }`}
              >
                {row.original.label}
              </span>
            ) : (
              <span
                className={`font-semibold ${
                  row.original.key === '__untagged__'
                    ? 'text-slate-400'
                    : 'font-mono text-slate-100'
                }`}
              >
                {row.original.label}
              </span>
            )}
            {row.original.isZeroTradeDay && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                Día $0.00
              </span>
            )}
            {!row.original.isZeroTradeDay && row.original.subLabel && (
              <span
                className={`text-slate-400 ${
                  isExpanded ? 'text-sm' : 'text-xs'
                }`}
              >
                {row.original.subLabel}
              </span>
            )}
          </div>
        ),
      }),
    ];

    if (dimension === 'date') {
      baseCols.push(
        cubeColumnHelper.accessor('accountName', {
          header: 'Cuenta · Entorno',
          cell: ({ row }) => {
            const env = row.original.environment ?? 'SIM';
            const badgeClass =
              env === 'LIVE'
                ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                : env === 'PLAYBACK'
                  ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                  : 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30';
            return (
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded font-medium ${
                    isExpanded ? 'px-2.5 py-1 text-sm' : 'px-2 py-0.5 text-xs'
                  } ${badgeClass}`}
                >
                  {row.original.accountName || '—'}
                </span>
                <span className="text-[11px] text-slate-400">{env}</span>
              </div>
            );
          },
        }),
        cubeColumnHelper.accessor('strategyCode', {
          header: 'Estrategia · Ver.',
          cell: ({ row }) => (
            <div>
              <span
                className={`font-medium text-slate-200 ${
                  isExpanded ? 'text-base' : 'text-[13px]'
                }`}
              >
                {row.original.strategyCode || '—'}
              </span>
              {row.original.versionTag && (
                <span
                  className={`ml-2 rounded bg-slate-800/80 px-2 py-0.5 font-mono text-slate-300 ${
                    isExpanded ? 'text-sm' : 'text-xs'
                  }`}
                >
                  {row.original.versionTag}
                </span>
              )}
            </div>
          ),
        }),
        cubeColumnHelper.accessor('instrument', {
          header: 'Instrumento',
          cell: (info) => (
            <span className="text-slate-300">{info.getValue() || '—'}</span>
          ),
        })
      );
    }

    baseCols.push(
      cubeColumnHelper.accessor('count', {
        header: countTitle,
        cell: (info) => (
          <span className="tabular-nums text-slate-300">{info.getValue()}</span>
        ),
      }),
      cubeColumnHelper.accessor('winRate', {
        header: 'Win %',
        cell: ({ row }) =>
          row.original.isZeroTradeDay ? (
            <span className="text-slate-500">—</span>
          ) : (
            <span className="tabular-nums text-slate-200">
              {row.original.winRate.toFixed(1)}%
            </span>
          ),
      }),
      cubeColumnHelper.accessor('profitFactorLabel', {
        header: 'Profit Factor',
        cell: (info) => (
          <span className="tabular-nums text-slate-200">{info.getValue()}</span>
        ),
      }),
      cubeColumnHelper.accessor('netPnl', {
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
      cubeColumnHelper.accessor('commission', {
        header: 'Comisión',
        cell: (info) => (
          <span className="tabular-nums text-slate-400">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      cubeColumnHelper.accessor('maeMax', {
        header: 'MAE Máx',
        cell: (info) => (
          <span className="tabular-nums text-slate-400">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      cubeColumnHelper.accessor('mfeMax', {
        header: 'MFE Máx',
        cell: (info) => (
          <span className="tabular-nums text-slate-400">
            {formatMoney(info.getValue())}
          </span>
        ),
      })
    );

    if (dimension === 'date') {
      baseCols.push(
        cubeColumnHelper.display({
          id: 'sessionEvidence',
          header: 'Evidencia',
          cell: ({ row }) => (
            <div className="flex items-center justify-end gap-1.5 text-slate-400">
              {(row.original.attachmentsCount ?? 0) > 0 && (
                <span
                  className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-xs text-sky-300"
                  title="Gráfica(s) del día adjuntas"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {row.original.attachmentsCount}
                </span>
              )}
              {row.original.hasNotes && (
                <span
                  className="inline-flex items-center rounded bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300"
                  title="Comentario del día guardado"
                >
                  <FileText className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
          ),
        })
      );
    }

    return baseCols;
  }, [countTitle, dimTitle, dimension, isExpanded]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-slate-800 py-10 text-center text-sm text-slate-400">
        No hay datos para agrupar en esta dimensión.
      </div>
    );
  }

  return (
    <div
      className={`overflow-x-auto overflow-y-auto rounded-lg border border-slate-800 ${
        isExpanded ? 'max-h-[calc(100vh-290px)] min-h-[380px]' : 'max-h-[540px]'
      }`}
    >
      <table
        className={`w-full text-left ${isExpanded ? 'text-base' : 'text-[13px]'}`}
      >
        <thead
          className={`sticky top-0 z-10 border-b border-slate-800 bg-[#0d1422] text-slate-300 shadow-[0_1px_0_0_#1e293b] ${
            isExpanded ? 'text-sm' : 'text-xs'
          }`}
        >
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header) => (
                <th
                  key={header.id}
                  onClick={header.column.getToggleSortingHandler()}
                  className={`cursor-pointer select-none font-semibold hover:text-white ${
                    isExpanded ? 'px-4 py-3.5' : 'px-3 py-2.5'
                  }`}
                >
                  <div className="inline-flex items-center gap-1.5">
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext()
                    )}
                    <ArrowUpDown className="h-3.5 w-3.5 opacity-55" />
                  </div>
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody className="divide-y divide-slate-800/70">
          {table.getRowModel().rows.map((row) => {
            const sid = row.original.sessionId;
            const canOpenSession = dimension === 'date' && Boolean(sid);
            return (
              <tr
                key={row.id}
                onDoubleClick={() => {
                  if (canOpenSession && sid) {
                    onSessionDoubleClick(sid);
                  }
                }}
                title={
                  canOpenSession
                    ? 'Doble clic para abrir Expediente del Día (gráfica y comentario)'
                    : undefined
                }
                className={`transition hover:bg-slate-800/40 ${
                  canOpenSession ? 'cursor-pointer' : ''
                }`}
              >
                {row.getVisibleCells().map((cell) => (
                  <td
                    key={cell.id}
                    className={isExpanded ? 'px-4 py-3.5' : 'px-3 py-2.5'}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
