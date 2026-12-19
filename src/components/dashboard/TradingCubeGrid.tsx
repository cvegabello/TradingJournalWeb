'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  Expand,
  FileText,
  Layers,
  Maximize2,
  Minimize2,
  Shrink,
  StickyNote,
} from 'lucide-react';

import type {
  AnalyticsCampaignRow,
  AnalyticsDashboardResponse,
  AuditIncompleteDate,
  CubeGroupRow,
  TimeGranularity,
  TimePeriodRow,
} from '@/lib/analytics';
import {
  buildDynamicPivotTree,
  computeCumulativeByStrategy,
  PIVOT_DIMENSION_LABELS,
  TIME_GRANULARITY_OPTIONS,
  type PivotDimensionKey,
  type PivotTreeNode,
} from '@/lib/pivot-cube';
import {
  DashboardFiltersSidebar,
  type DashboardFilterState,
} from './DashboardFiltersSidebar';

export type CubeViewMode = 'campaigns' | 'pivot';
export type GridDensityScale = 'compact' | 'normal' | 'comfortable';

interface CampaignRowWithCum extends AnalyticsCampaignRow {
  cumulativeStrategyPnl: number;
}

export interface GridModalFilterPanelProps {
  filters: DashboardFilterState;
  filterOptions: AnalyticsDashboardResponse['filterOptions'];
  activeFilterCount: number;
  isLoading: boolean;
  onUpdateFilter: <K extends keyof DashboardFilterState>(
    key: K,
    value: DashboardFilterState[K]
  ) => void;
  onSubmitSearchEnter: () => void;
  onRefresh: () => void;
  onReset: () => void;
}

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
  filterPanelProps?: GridModalFilterPanelProps;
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

function formatMoney(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

function getDensityClasses(scale: GridDensityScale) {
  switch (scale) {
    case 'compact':
      return {
        tableText: 'text-xs',
        headText: 'text-[11px]',
        cellPad: 'px-2.5 py-2',
        headPad: 'px-2.5 py-2.5',
        badgeText: 'text-[11px]',
      };
    case 'comfortable':
      return {
        tableText: 'text-[17px]',
        headText: 'text-[15px]',
        cellPad: 'px-4 py-3.5',
        headPad: 'px-4 py-4',
        badgeText: 'text-sm',
      };
    default:
      return {
        tableText: 'text-[15px]',
        headText: 'text-sm',
        cellPad: 'px-3.5 py-3',
        headPad: 'px-3.5 py-3.5',
        badgeText: 'text-[13px]',
      };
  }
}

function EvidenceBadges({
  attachmentsCount,
  hasRawLog,
  hasNotes,
}: {
  attachmentsCount: number;
  hasRawLog: boolean;
  hasNotes: boolean;
}) {
  return (
    <div className="flex items-center justify-end gap-1.5 text-slate-400">
      {attachmentsCount > 0 && (
        <span
          className="inline-flex items-center gap-1 rounded bg-sky-500/15 px-2 py-0.5 text-xs text-sky-300"
          title="Capturas adjuntas"
        >
          <Camera className="h-3.5 w-3.5" />
          {attachmentsCount}
        </span>
      )}
      {hasRawLog && (
        <span
          className="inline-flex items-center rounded bg-amber-500/15 px-2 py-0.5 text-xs text-amber-300"
          title="Log / Radiografía NT8 guardado"
        >
          <FileText className="h-3.5 w-3.5" />
        </span>
      )}
      {hasNotes && (
        <span
          className="inline-flex items-center rounded bg-emerald-500/15 px-2 py-0.5 text-xs text-emerald-300"
          title="Nota del trader guardada"
        >
          <StickyNote className="h-3.5 w-3.5" />
        </span>
      )}
    </div>
  );
}

const campaignColumnHelper = createColumnHelper<CampaignRowWithCum>();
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
  filterPanelProps,
}: TradingCubeGridProps) {
  const [viewMode, setViewMode] = useState<CubeViewMode>('campaigns');
  const [pivotLevels, setPivotLevels] = useState<PivotDimensionKey[]>(['time']);
  const [timeGranularity, setTimeGranularity] =
    useState<TimeGranularity>('daily');

  // Estados de tamaño, pantalla completa, filtros internos y densidad adaptativa del modal
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isModalFiltersOpen, setIsModalFiltersOpen] = useState(false);
  const [modalSize, setModalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [containerDims, setContainerDims] = useState<{
    width: number;
    height: number;
  }>({ width: 1200, height: 600 });

  const sectionRef = useRef<HTMLElement | null>(null);
  const dragStateRef = useRef<{
    edge: 'right' | 'bottom' | 'corner';
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);

  // Acumulado cronológico independiente por estrategia sobre el rango filtrado
  const cumulativeByCampaignId = useMemo(
    () => computeCumulativeByStrategy(campaigns),
    [campaigns]
  );

  const campaignsWithCumulative = useMemo<CampaignRowWithCum[]>(
    () =>
      campaigns.map((camp) => ({
        ...camp,
        cumulativeStrategyPnl: cumulativeByCampaignId.get(camp.id) ?? 0,
      })),
    [campaigns, cumulativeByCampaignId]
  );

  const usesTimeDimension = pivotLevels.includes('time');
  const activeFilterTag = filterPanelProps?.filters.tag;
  const activeFilterExitName = filterPanelProps?.filters.exitName;

  const pivotTreeData = useMemo(() => {
    if (viewMode !== 'pivot') return [];
    return buildDynamicPivotTree({
      levels: pivotLevels,
      timeGranularity,
      campaigns,
      dailyRows: cubes.byDate,
      activeFilterTag,
      activeFilterExitName,
    });
  }, [
    viewMode,
    pivotLevels,
    timeGranularity,
    campaigns,
    cubes.byDate,
    activeFilterTag,
    activeFilterExitName,
  ]);

  useEffect(() => {
    if (!isExpanded) {
      setIsFullScreen(false);
      setIsModalFiltersOpen(false);
      setModalSize(null);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !hasActiveSubModal) {
        onToggleExpand();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExpanded, hasActiveSubModal, onToggleExpand]);

  // Observar ancho/alto real del contenedor para ajustar densidad tipográfica dinámicamente
  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setContainerDims({
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [isExpanded, isFullScreen]);

  // Manejo de arrastre para redimensionar manualmente el modal expandido
  const startResize = useCallback(
    (edge: 'right' | 'bottom' | 'corner', e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const el = sectionRef.current;
      const rect = el?.getBoundingClientRect();
      const currentW =
        rect?.width ??
        modalSize?.width ??
        Math.min(window.innerWidth * 0.95, 2200);
      const currentH =
        rect?.height ?? modalSize?.height ?? window.innerHeight * 0.88;

      if (isFullScreen) {
        setIsFullScreen(false);
      }
      setModalSize({
        width: Math.round(currentW),
        height: Math.round(currentH),
      });

      dragStateRef.current = {
        edge,
        startX: e.clientX,
        startY: e.clientY,
        startW: currentW,
        startH: currentH,
      };
    },
    [isFullScreen, modalSize]
  );

  useEffect(() => {
    if (!isExpanded) return;

    const handlePointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;

      const minW = Math.min(720, window.innerWidth - 16);
      const minH = Math.min(460, window.innerHeight - 16);
      const maxW = window.innerWidth - 16;
      const maxH = window.innerHeight - 16;

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;

      setModalSize((prev) => {
        const baseW = prev?.width ?? drag.startW;
        const baseH = prev?.height ?? drag.startH;

        const nextW =
          drag.edge === 'right' || drag.edge === 'corner'
            ? Math.max(minW, Math.min(maxW, Math.round(drag.startW + dx)))
            : baseW;
        const nextH =
          drag.edge === 'bottom' || drag.edge === 'corner'
            ? Math.max(minH, Math.min(maxH, Math.round(drag.startH + dy)))
            : baseH;

        return { width: nextW, height: nextH };
      });
    };

    const handlePointerUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [isExpanded]);

  const densityScale: GridDensityScale = useMemo(() => {
    if (!isExpanded) return 'normal';
    if (isFullScreen) return 'comfortable';
    const w = modalSize?.width ?? containerDims.width;
    const h = modalSize?.height ?? containerDims.height;
    if (w < 940 || h < 560) return 'compact';
    if (w >= 1100 && h >= 580) return 'comfortable';
    return 'normal';
  }, [isExpanded, isFullScreen, modalSize, containerDims]);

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

  const modalStyle: React.CSSProperties | undefined =
    isExpanded && !isFullScreen && modalSize
      ? {
          width: `${modalSize.width}px`,
          height: `${modalSize.height}px`,
          minWidth: 'min(720px, calc(100vw - 16px))',
          minHeight: 'min(460px, calc(100vh - 16px))',
          maxWidth: 'calc(100vw - 16px)',
          maxHeight: 'calc(100vh - 16px)',
        }
      : undefined;

  const isCompactHeader = densityScale === 'compact';

  const sectionContent = (
    <section
      ref={sectionRef}
      style={modalStyle}
      onClick={isExpanded ? (e) => e.stopPropagation() : undefined}
      className={
        isExpanded
          ? isFullScreen
            ? 'relative flex h-screen w-screen flex-col gap-3 border border-slate-800 bg-[#0f1624] p-5 shadow-2xl'
            : modalSize
              ? 'relative flex flex-col gap-3 rounded-2xl border border-slate-700 bg-[#0f1624] p-5 shadow-2xl'
              : 'relative flex h-[88vh] w-[95vw] min-w-[min(720px,calc(100vw-16px))] min-h-[min(460px,calc(100vh-16px))] max-w-[2200px] flex-col gap-4 rounded-2xl border border-slate-700 bg-[#0f1624] p-5 shadow-2xl'
          : 'space-y-4 rounded-xl border border-slate-800 bg-[#0f1624] p-5'
      }
    >
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h2
            className={`font-semibold text-slate-100 ${
              isCompactHeader ? 'text-base' : 'text-lg'
            }`}
          >
            Grilla y Cubo Analítico
          </h2>
          <p
            className={`text-slate-400 ${
              isCompactHeader ? 'text-xs' : 'text-sm'
            }`}
          >
            {viewMode === 'campaigns'
              ? 'Lista de Campañas consolidadas. Expande para ver patas (_C1/_T1) o haz doble clic en una fila para abrir el Expediente.'
              : pivotLevels.length === 1 && pivotLevels[0] === 'time'
                ? 'Jerarquía temporal estricta (Anual → Semestral → Trimestral → Mensual → Semanal → Diaria). Haz clic para desplegar campañas o doble clic en una sesión diaria para Expediente del Día.'
                : `Cubo dinámico combinado (${pivotSummaryPath}). Haz clic en cualquier fila para desplegar subniveles o ver sus campañas.`}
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
                className={`rounded-lg font-medium transition ${
                  isCompactHeader
                    ? 'px-2.5 py-1.5 text-xs'
                    : 'px-3.5 py-2 text-sm'
                } ${
                  isActive
                    ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                    : 'border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          {isExpanded && (
            <button
              type="button"
              onClick={() => setIsFullScreen((prev) => !prev)}
              title={
                isFullScreen
                  ? 'Restaurar tamaño normal del modal'
                  : 'Maximizar a pantalla completa real (100vw × 100vh)'
              }
              className={`inline-flex items-center gap-1.5 rounded-lg border font-semibold transition ${
                isCompactHeader
                  ? 'px-2.5 py-1.5 text-xs'
                  : 'px-3 py-2 text-sm'
              } ${
                isFullScreen
                  ? 'border-sky-500/40 bg-sky-500/20 text-sky-300 hover:bg-sky-500/30'
                  : 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-sky-500/40 hover:text-sky-300'
              }`}
            >
              {isFullScreen ? (
                <>
                  <Shrink className="h-4 w-4" />
                  <span>Tamaño normal</span>
                </>
              ) : (
                <>
                  <Expand className="h-4 w-4" />
                  <span>Pantalla completa</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpand}
            title={
              isExpanded
                ? 'Contraer tabla y volver al dashboard (Esc)'
                : 'Abrir tabla en visor amplio redimensionable'
            }
            className={`ml-0.5 inline-flex items-center gap-1.5 rounded-lg font-semibold transition ${
              isCompactHeader
                ? 'px-2.5 py-1.5 text-xs'
                : 'px-3.5 py-2 text-sm'
            } ${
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

      <div
        className={
          isExpanded
            ? 'flex min-h-0 flex-1 flex-col gap-3 md:flex-row'
            : 'space-y-4'
        }
      >
        {isExpanded && filterPanelProps && (
          <DashboardFiltersSidebar
            mode="modal"
            filters={filterPanelProps.filters}
            filterOptions={filterPanelProps.filterOptions}
            activeFilterCount={filterPanelProps.activeFilterCount}
            isOpen={isModalFiltersOpen}
            isLoading={filterPanelProps.isLoading}
            onToggleOpen={setIsModalFiltersOpen}
            onUpdateFilter={filterPanelProps.onUpdateFilter}
            onSubmitSearchEnter={filterPanelProps.onSubmitSearchEnter}
            onRefresh={filterPanelProps.onRefresh}
            onReset={filterPanelProps.onReset}
          />
        )}

        <div
          className={
            isExpanded
              ? 'flex min-w-0 min-h-0 flex-1 flex-col gap-3'
              : 'space-y-4'
          }
        >
          {viewMode === 'pivot' && (
            <div className="space-y-2.5 rounded-xl border border-slate-800/90 bg-slate-900/45 p-3">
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
                    {PIVOT_DIMENSION_KEYS.filter((d) => d !== level1).map(
                      (dim) => (
                        <option key={dim} value={dim}>
                          {PIVOT_DIMENSION_LABELS[dim]}
                        </option>
                      )
                    )}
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
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-800/80 pt-2">
                  <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Granularidad de Tiempo:
                  </span>
                  {TIME_GRANULARITY_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimeGranularity(opt.id)}
                      className={`rounded-md px-3 py-1 text-xs font-semibold transition ${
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
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs sm:text-sm text-amber-200">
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
                    . Recuerda cargar su reporte o registrar su Día $0.00 en
                    Carga NT8.
                  </span>
                </div>
              </div>
            )}

          {viewMode === 'campaigns' ? (
            <CampaignsTable
              data={campaignsWithCumulative}
              isExpanded={isExpanded}
              densityScale={densityScale}
              onCampaignDoubleClick={onCampaignDoubleClick}
            />
          ) : (
            <PivotTreeTable
              key={`${pivotLevels.join('-')}-${timeGranularity}`}
              data={pivotTreeData}
              levels={pivotLevels}
              timeGranularity={timeGranularity}
              isExpanded={isExpanded}
              densityScale={densityScale}
              cumulativeByCampaignId={cumulativeByCampaignId}
              onCampaignSelect={onCampaignDoubleClick}
              onSessionDoubleClick={onSessionDoubleClick}
            />
          )}
        </div>
      </div>

      {/* Controladores de redimensionamiento manual en modal expandido */}
      {isExpanded && !isFullScreen && (
        <>
          <div
            onPointerDown={(e) => startResize('right', e)}
            title="Arrastra para ajustar el ancho"
            className="absolute right-0 top-4 bottom-4 w-2 cursor-ew-resize rounded-r hover:bg-sky-500/30"
          />
          <div
            onPointerDown={(e) => startResize('bottom', e)}
            title="Arrastra para ajustar el alto"
            className="absolute bottom-0 left-4 right-4 h-2 cursor-ns-resize rounded-b hover:bg-sky-500/30"
          />
          <div
            onPointerDown={(e) => startResize('corner', e)}
            title="Arrastra la esquina para redimensionar"
            className="absolute bottom-1 right-1 z-20 flex h-5 w-5 cursor-nwse-resize items-end justify-end rounded p-0.5 text-slate-400 hover:bg-sky-500/20 hover:text-sky-300"
          >
            <svg viewBox="0 0 12 12" className="h-3.5 w-3.5 fill-current">
              <path d="M11 2v9H2l9-9zm-3 5v4H4l4-4z" opacity="0.65" />
            </svg>
          </div>
        </>
      )}
    </section>
  );

  if (isExpanded) {
    return (
      <div
        onClick={() => {
          if (!hasActiveSubModal) onToggleExpand();
        }}
        className={`fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm ${
          isFullScreen ? 'p-0' : 'p-2 sm:p-4'
        }`}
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
  densityScale,
  onCampaignDoubleClick,
}: {
  data: CampaignRowWithCum[];
  isExpanded: boolean;
  densityScale: GridDensityScale;
  onCampaignDoubleClick: (campaign: AnalyticsCampaignRow) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'entryTime', desc: true },
  ]);
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const d = getDensityClasses(densityScale);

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
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
          ) : null,
      }),
      campaignColumnHelper.accessor('entryTime', {
        header: 'Fecha / Entrada',
        cell: (info) => (
          <div className={`whitespace-nowrap font-mono text-slate-200 ${d.tableText}`}>
            {info.getValue().replace('T', ' ')}
          </div>
        ),
      }),
      campaignColumnHelper.accessor('accountName', {
        header: 'Cuenta',
        cell: (info) => (
          <span
            className={`rounded bg-slate-800 px-2 py-0.5 font-medium text-sky-300 ${d.badgeText}`}
          >
            {info.getValue()}
          </span>
        ),
      }),
      campaignColumnHelper.accessor('strategyCode', {
        header: 'Estrategia · Ver.',
        cell: ({ row }) => (
          <div className="whitespace-nowrap">
            <span className={`font-medium text-slate-200 ${d.tableText}`}>
              {row.original.strategyCode}
            </span>
            <span
              className={`ml-2 rounded bg-slate-800/80 px-2 py-0.5 font-mono text-slate-300 ${d.badgeText}`}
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
                className={`rounded px-2 py-0.5 font-semibold ${d.badgeText} ${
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
                    className={`rounded bg-sky-500/10 px-2 py-0.5 text-sky-300 ${d.badgeText}`}
                  >
                    #{t}
                  </span>
                ))}
                {row.original.tags.length > 3 && (
                  <span className={`text-slate-400 ${d.badgeText}`}>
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
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums text-slate-300">
            <Layers className="h-4 w-4 text-slate-500" />
            {row.original.totalQty} ({row.original.legs.length})
          </span>
        ),
      }),
      campaignColumnHelper.accessor('maeMax', {
        header: 'MAE / MFE',
        cell: ({ row }) => (
          <span className={`whitespace-nowrap tabular-nums text-slate-300 ${d.tableText}`}>
            ${row.original.maeMax.toFixed(2)} / ${row.original.mfeMax.toFixed(2)}
          </span>
        ),
      }),
      campaignColumnHelper.accessor('commission', {
        header: 'Comisión',
        cell: (info) => (
          <span className="whitespace-nowrap tabular-nums text-slate-400">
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
              className={`whitespace-nowrap font-bold tabular-nums ${
                v >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {formatMoney(v, true)}
            </span>
          );
        },
      }),
      campaignColumnHelper.accessor('cumulativeStrategyPnl', {
        header: () => (
          <span title="Acumulado cronológico por estrategia en el rango filtrado">
            Acumulado
          </span>
        ),
        cell: ({ row, getValue }) => {
          const v = getValue();
          return (
            <span
              title={`Acumulado cronológico de ${row.original.strategyCode} en el rango filtrado`}
              className={`whitespace-nowrap font-bold tabular-nums ${
                v >= 0 ? 'text-emerald-300' : 'text-rose-300'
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
          <EvidenceBadges
            attachmentsCount={row.original.attachmentsCount}
            hasRawLog={row.original.hasRawLog}
            hasNotes={row.original.hasNotes}
          />
        ),
      }),
    ],
    [d.badgeText, d.tableText]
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
      <table className={`w-full text-left ${d.tableText}`}>
        <thead
          className={`sticky top-0 z-10 border-b border-slate-800 bg-[#0d1422] text-slate-300 shadow-[0_1px_0_0_#1e293b] ${d.headText}`}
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
                    className={`whitespace-nowrap font-semibold ${d.headPad} ${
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
                  <td key={cell.id} className={d.cellPad}>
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
                            className={`grid grid-cols-2 gap-2 rounded border border-slate-800 bg-slate-900/60 px-3.5 py-2 sm:grid-cols-7 ${d.badgeText}`}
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
                            <span
                              className="text-right text-slate-600"
                              title="El acumulado corresponde al cierre de campaña"
                            >
                              —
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
  densityScale,
  cumulativeByCampaignId,
  onCampaignSelect,
  onSessionDoubleClick,
}: {
  data: PivotTreeNode[];
  levels: PivotDimensionKey[];
  timeGranularity: TimeGranularity;
  isExpanded: boolean;
  densityScale: GridDensityScale;
  cumulativeByCampaignId: Map<number, number>;
  onCampaignSelect: (campaign: AnalyticsCampaignRow) => void;
  onSessionDoubleClick: (sessionId: number) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const d = getDensityClasses(densityScale);

  useEffect(() => {
    setExpanded({});
  }, [levels, timeGranularity]);

  const hasNestedChildren = useMemo(
    () =>
      data.some(
        (node) =>
          node.children.length > 0 || (node.matchedCampaigns?.length ?? 0) > 0
      ),
    [data]
  );

  const primaryDimensionLabel =
    levels.length === 1 && levels[0] === 'time'
      ? `Período (${TIME_GRANULARITY_OPTIONS.find((t) => t.id === timeGranularity)?.label ?? timeGranularity})`
      : levels.map((dim) => PIVOT_DIMENSION_LABELS[dim]).join(' → ');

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
                  <span
                    className={`rounded bg-slate-800/90 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300`}
                  >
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
            <span className="whitespace-nowrap tabular-nums text-slate-300">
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
          <span className="whitespace-nowrap tabular-nums text-slate-200">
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
          <span className="whitespace-nowrap tabular-nums text-slate-200">
            {info.getValue().toFixed(1)}%
          </span>
        ),
      }),
      pivotColumnHelper.accessor('profitFactorLabel', {
        header: 'Profit Factor',
        cell: (info) => (
          <span className="whitespace-nowrap tabular-nums text-slate-200">
            {info.getValue()}
          </span>
        ),
      }),
      pivotColumnHelper.accessor('netPnl', {
        header: 'PnL Neto',
        cell: (info) => {
          const v = info.getValue();
          return (
            <span
              className={`whitespace-nowrap font-bold tabular-nums ${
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
          <span className="whitespace-nowrap tabular-nums text-slate-400">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      pivotColumnHelper.accessor('maeMax', {
        header: 'MAE Máx',
        cell: (info) => (
          <span className="whitespace-nowrap tabular-nums text-slate-300">
            {formatMoney(info.getValue())}
          </span>
        ),
      }),
      pivotColumnHelper.accessor('mfeMax', {
        header: 'MFE Máx',
        cell: (info) => (
          <span className="whitespace-nowrap tabular-nums text-slate-300">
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
    getRowCanExpand: (row) =>
      row.original.children.length > 0 ||
      (row.original.matchedCampaigns?.length ?? 0) > 0,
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
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            Haz clic en una fila para desplegar subniveles o ver sus campañas
            individuales (clic en una campaña para abrir su Expediente).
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
        <table className={`w-full text-left ${d.tableText}`}>
          <thead
            className={`sticky top-0 z-10 border-b border-slate-800 bg-[#0d1422] text-slate-300 shadow-[0_1px_0_0_#1e293b] ${d.headText}`}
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
                      className={`whitespace-nowrap font-semibold ${d.headPad} ${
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
              const leafCampaigns =
                row.original.children.length === 0
                  ? row.original.matchedCampaigns ?? []
                  : [];

              return (
                <Fragment key={row.id}>
                  <tr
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
                        ? 'Clic para ver campañas del día · Doble clic para abrir Expediente del Día'
                        : canExpand
                          ? 'Clic para expandir / contraer'
                          : undefined
                    }
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className={d.cellPad}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </td>
                    ))}
                  </tr>

                  {row.getIsExpanded() && leafCampaigns.length > 0 && (
                    <tr className="bg-[#070b14]/95">
                      <td
                        colSpan={row.getVisibleCells().length}
                        className="px-5 py-3"
                      >
                        <div className="space-y-2 rounded-lg border border-slate-800/90 bg-[#0b101b] p-3">
                          <div className="flex items-center justify-between text-xs text-slate-400">
                            <span className="font-semibold text-sky-300">
                              Campañas incluidas en &ldquo;{row.original.label}&rdquo; (
                              {leafCampaigns.length})
                            </span>
                            <span>Clic en cualquier fila para abrir su Expediente</span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className={`w-full text-left ${d.tableText}`}>
                              <thead
                                className={`border-b border-slate-800 uppercase tracking-wider text-slate-400 ${d.badgeText}`}
                              >
                                <tr>
                                  <th className="px-2.5 py-2">Entrada</th>
                                  <th className="px-2.5 py-2">Cuenta</th>
                                  <th className="px-2.5 py-2">Estrategia · Ver.</th>
                                  <th className="px-2.5 py-2">Setup · Dir.</th>
                                  <th className="px-2.5 py-2">Motivo Salida</th>
                                  <th className="px-2.5 py-2">MAE / MFE</th>
                                  <th className="px-2.5 py-2 text-right">
                                    PnL Neto
                                  </th>
                                  <th
                                    className="px-2.5 py-2 text-right"
                                    title="Acumulado cronológico por estrategia en el rango filtrado"
                                  >
                                    Acumulado
                                  </th>
                                  <th className="px-2.5 py-2 text-right">
                                    Evidencia
                                  </th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/60">
                                {leafCampaigns.map((camp) => {
                                  const exitNames = Array.from(
                                    new Set(camp.legs.map((l) => l.exitName))
                                  ).join(', ');
                                  const cum =
                                    cumulativeByCampaignId.get(camp.id) ?? 0;

                                  return (
                                    <tr
                                      key={camp.id}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onCampaignSelect(camp);
                                      }}
                                      onDoubleClick={(e) => {
                                        e.stopPropagation();
                                        onCampaignSelect(camp);
                                      }}
                                      className="cursor-pointer transition hover:bg-sky-500/10"
                                      title="Abrir Expediente del Trade"
                                    >
                                      <td className="whitespace-nowrap px-2.5 py-2 font-mono text-slate-200">
                                        {camp.entryTime.replace('T', ' ')}
                                      </td>
                                      <td className="whitespace-nowrap px-2.5 py-2">
                                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-sky-300">
                                          {camp.accountName}
                                        </span>
                                      </td>
                                      <td className="whitespace-nowrap px-2.5 py-2 text-slate-200">
                                        {camp.strategyCode}{' '}
                                        <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-400">
                                          {camp.versionTag}
                                        </span>
                                      </td>
                                      <td className="whitespace-nowrap px-2.5 py-2">
                                        <span className="font-semibold text-slate-100">
                                          {camp.setupName}
                                        </span>
                                        <span
                                          className={`ml-1.5 rounded px-1.5 py-0.5 font-semibold ${
                                            camp.direction === 'LONG'
                                              ? 'bg-emerald-500/15 text-emerald-300'
                                              : 'bg-rose-500/15 text-rose-300'
                                          }`}
                                        >
                                          {camp.direction}
                                        </span>
                                      </td>
                                      <td
                                        className="max-w-[220px] truncate px-2.5 py-2 text-slate-300"
                                        title={exitNames}
                                      >
                                        {exitNames || '—'}
                                      </td>
                                      <td className="whitespace-nowrap px-2.5 py-2 tabular-nums text-slate-400">
                                        ${camp.maeMax.toFixed(2)} / $
                                        {camp.mfeMax.toFixed(2)}
                                      </td>
                                      <td
                                        className={`whitespace-nowrap px-2.5 py-2 text-right font-bold tabular-nums ${
                                          camp.netPnl >= 0
                                            ? 'text-emerald-400'
                                            : 'text-rose-400'
                                        }`}
                                      >
                                        {formatMoney(camp.netPnl, true)}
                                      </td>
                                      <td
                                        className={`whitespace-nowrap px-2.5 py-2 text-right font-bold tabular-nums ${
                                          cum >= 0
                                            ? 'text-emerald-300'
                                            : 'text-rose-300'
                                        }`}
                                        title={`Acumulado cronológico de ${camp.strategyCode} en el rango filtrado`}
                                      >
                                        {formatMoney(cum, true)}
                                      </td>
                                      <td className="px-2.5 py-2 text-right">
                                        <EvidenceBadges
                                          attachmentsCount={
                                            camp.attachmentsCount
                                          }
                                          hasRawLog={camp.hasRawLog}
                                          hasNotes={camp.hasNotes}
                                        />
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
