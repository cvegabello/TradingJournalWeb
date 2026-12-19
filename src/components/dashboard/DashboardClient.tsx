'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Filter,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Search,
  UploadCloud,
} from 'lucide-react';

import type { AnalyticsDashboardResponse } from '@/lib/analytics';
import { KpiCards } from './KpiCards';
import { AnalyticsCharts } from './AnalyticsCharts';
import { TradingCubeGrid } from './TradingCubeGrid';
import { TradeDetailModal } from './TradeDetailModal';
import { SessionDetailModal } from './SessionDetailModal';

interface FilterState {
  dateFrom: string;
  dateTo: string;
  accountId: string;
  strategyId: string;
  strategyVersionId: string;
  instrument: string;
  direction: string;
  setupName: string;
  exitName: string;
  tag: string;
  searchText: string;
  hourFrom: string;
  hourTo: string;
}

const EMPTY_FILTERS: FilterState = {
  dateFrom: '',
  dateTo: '',
  accountId: '',
  strategyId: '',
  strategyVersionId: '',
  instrument: '',
  direction: '',
  setupName: '',
  exitName: '',
  tag: '',
  searchText: '',
  hourFrom: '',
  hourTo: '',
};

function formatClockTime(date: Date): string {
  return date.toLocaleTimeString('es-CO', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function DashboardClient({
  initialData,
}: {
  initialData: AnalyticsDashboardResponse;
}) {
  const [data, setData] = useState<AnalyticsDashboardResponse>(initialData);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [isLoading, setIsLoading] = useState(false);
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState<string>('');
  const [isFiltersOpen, setIsFiltersOpen] = useState(true);
  const [isGridExpanded, setIsGridExpanded] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(
    null
  );
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(
    null
  );
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const availableVersions = useMemo(() => {
    if (!filters.strategyId) {
      return data.filterOptions.strategies.flatMap((s) =>
        s.versions.map((v) => ({
          ...v,
          label: `${s.codeName} (${v.versionTag})`,
        }))
      );
    }
    const found = data.filterOptions.strategies.find(
      (s) => String(s.id) === filters.strategyId
    );
    return (found?.versions ?? []).map((v) => ({
      ...v,
      label: v.versionTag,
    }));
  }, [data.filterOptions.strategies, filters.strategyId]);

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v.trim() !== '').length,
    [filters]
  );

  const fetchFiltered = useCallback(async (nextFilters: FilterState) => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      for (const [key, val] of Object.entries(nextFilters)) {
        if (val) params.set(key, val);
      }
      const res = await fetch(`/api/analytics?${params.toString()}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const json = (await res.json()) as AnalyticsDashboardResponse;
        setData(json);
        setLastUpdatedLabel(formatClockTime(new Date()));
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleRefreshPreservingFilters = useCallback(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    void fetchFiltered(filters);
  }, [fetchFiltered, filters]);

  function updateFilter<K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) {
    const updated: FilterState = { ...filters, [key]: value };
    if (key === 'strategyId') {
      updated.strategyVersionId = '';
    }
    setFilters(updated);

    if (key === 'searchText') {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
      searchDebounceRef.current = setTimeout(() => {
        void fetchFiltered(updated);
      }, 250);
      return;
    }

    void fetchFiltered(updated);
  }

  function resetFilters() {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
    }
    setFilters(EMPTY_FILTERS);
    void fetchFiltered(EMPTY_FILTERS);
  }

  useEffect(() => {
    setData(initialData);
    setLastUpdatedLabel(formatClockTime(new Date()));
  }, [initialData]);

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current);
      }
    };
  }, []);

  const hasAnyData =
    data.kpis.totalCampaigns > 0 ||
    data.kpis.zeroTradeDays > 0 ||
    activeFilterCount > 0;

  const labelClass =
    'mb-1 block text-xs font-medium uppercase tracking-wider text-slate-400';
  const controlClass =
    'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none';

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* PANEL LATERAL IZQUIERDO DE FILTROS (STICKY + COMPRIMIBLE) */}
      {isFiltersOpen ? (
        <aside className="w-full shrink-0 rounded-xl border border-slate-800 bg-[#0f1624] lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100vh-6rem)] lg:w-[300px] lg:flex-col xl:w-[320px]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3.5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <Filter className="h-4 w-4 text-sky-400" />
              <span>Filtros</span>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-semibold text-sky-300">
                  {activeFilterCount}
                </span>
              )}
              {isLoading && (
                <span className="text-xs font-normal text-sky-300">
                  ···
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  title="Limpiar todos los filtros"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Limpiar
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsFiltersOpen(false)}
                title="Comprimir panel de filtros"
                className="rounded-lg border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 transition hover:border-sky-500/40 hover:text-sky-300"
              >
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="space-y-3 p-4 lg:overflow-y-auto">
            {/* Buscador texto libre en Notas y Log */}
            <div>
              <label className={labelClass}>Buscar en Notas / Log</label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={filters.searchText}
                  onChange={(e) => updateFilter('searchText', e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      if (searchDebounceRef.current) {
                        clearTimeout(searchDebounceRef.current);
                      }
                      void fetchFiltered(filters);
                    }
                  }}
                  placeholder='Ej. "10.0tk", "AbortoCuna"...'
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-sm text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Rango de fechas */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={labelClass}>Desde</label>
                <input
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) => updateFilter('dateFrom', e.target.value)}
                  className={controlClass}
                />
              </div>
              <div>
                <label className={labelClass}>Hasta</label>
                <input
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) => updateFilter('dateTo', e.target.value)}
                  className={controlClass}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Cuenta</label>
              <select
                value={filters.accountId}
                onChange={(e) => updateFilter('accountId', e.target.value)}
                className={controlClass}
              >
                <option value="">Todas</option>
                {data.filterOptions.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.accountType})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Estrategia</label>
              <select
                value={filters.strategyId}
                onChange={(e) => updateFilter('strategyId', e.target.value)}
                className={controlClass}
              >
                <option value="">Todas</option>
                {data.filterOptions.strategies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.codeName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Versión</label>
              <select
                value={filters.strategyVersionId}
                onChange={(e) =>
                  updateFilter('strategyVersionId', e.target.value)
                }
                className={controlClass}
              >
                <option value="">Todas</option>
                {availableVersions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={labelClass}>Instrumento</label>
                <select
                  value={filters.instrument}
                  onChange={(e) => updateFilter('instrument', e.target.value)}
                  className={controlClass}
                >
                  <option value="">Todos</option>
                  {data.filterOptions.instruments.map((inst) => (
                    <option key={inst} value={inst}>
                      {inst}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={labelClass}>Dirección</label>
                <select
                  value={filters.direction}
                  onChange={(e) => updateFilter('direction', e.target.value)}
                  className={controlClass}
                >
                  <option value="">Todas</option>
                  <option value="LONG">LONG</option>
                  <option value="SHORT">SHORT</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelClass}>Setup</label>
              <select
                value={filters.setupName}
                onChange={(e) => updateFilter('setupName', e.target.value)}
                className={controlClass}
              >
                <option value="">Todos</option>
                {data.filterOptions.setups.map((setup) => (
                  <option key={setup} value={setup}>
                    {setup}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Motivo de Salida</label>
              <select
                value={filters.exitName}
                onChange={(e) => updateFilter('exitName', e.target.value)}
                className={controlClass}
              >
                <option value="">Todos</option>
                {data.filterOptions.exitNames.map((ex) => (
                  <option key={ex} value={ex}>
                    {ex}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Etiqueta (Tag)</label>
              <select
                value={filters.tag}
                onChange={(e) => updateFilter('tag', e.target.value)}
                className={controlClass}
              >
                <option value="">Todas</option>
                {data.filterOptions.tags.map((t) => (
                  <option key={t} value={t}>
                    #{t}
                  </option>
                ))}
              </select>
            </div>

            {/* Franja horaria */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className={labelClass}>Hora Desde</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  placeholder="Ej. 9"
                  value={filters.hourFrom}
                  onChange={(e) => updateFilter('hourFrom', e.target.value)}
                  className={controlClass}
                />
              </div>
              <div>
                <label className={labelClass}>Hora Hasta</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  placeholder="Ej. 16"
                  value={filters.hourTo}
                  onChange={(e) => updateFilter('hourTo', e.target.value)}
                  className={controlClass}
                />
              </div>
            </div>
          </div>
        </aside>
      ) : (
        <aside className="flex w-full shrink-0 items-center justify-between rounded-xl border border-slate-800 bg-[#0f1624] p-3 lg:sticky lg:top-20 lg:w-14 lg:flex-col lg:justify-start lg:gap-4 lg:py-4">
          <button
            type="button"
            onClick={() => setIsFiltersOpen(true)}
            title="Expandir panel de filtros"
            className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-200 transition hover:border-sky-500/40 hover:text-sky-300"
          >
            <PanelLeftOpen className="h-4 w-4" />
            <span className="text-sm font-medium lg:hidden">
              Mostrar Filtros
            </span>
          </button>

          <div
            className="flex items-center gap-1.5 lg:flex-col"
            title={
              activeFilterCount > 0
                ? `${activeFilterCount} filtro(s) activo(s)`
                : 'Sin filtros activos'
            }
          >
            <Filter className="h-4 w-4 text-sky-400" />
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-bold text-sky-300">
                {activeFilterCount}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={handleRefreshPreservingFilters}
            disabled={isLoading}
            title="Refrescar datos conservando filtros actuales"
            className="rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-sky-300 transition hover:border-sky-500/50 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>

          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              title="Limpiar filtros"
              className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          )}
        </aside>
      )}

      {/* ÁREA PRINCIPAL DERECHA: BARRA DE ACCIÓN + KPIs + GRÁFICAS + CUBO */}
      <div className="min-w-0 flex-1 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/90 bg-[#0f1624] px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-400">
            <span className="font-semibold text-slate-200">
              Resumen Analítico
            </span>
            {activeFilterCount > 0 ? (
              <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-semibold text-sky-300 ring-1 ring-sky-500/30">
                {activeFilterCount} filtro(s) activo(s)
              </span>
            ) : (
              <span className="text-slate-500">Sin filtros aplicados</span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {lastUpdatedLabel && (
              <span className="font-mono text-xs text-slate-400">
                Actualizado {lastUpdatedLabel}
              </span>
            )}
            <button
              type="button"
              onClick={handleRefreshPreservingFilters}
              disabled={isLoading}
              title="Consultar la BD manteniendo los filtros activos"
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              />
              <span>{isLoading ? 'Actualizando...' : 'Refrescar'}</span>
            </button>
          </div>
        </div>
        {!hasAnyData ? (
          <section className="rounded-xl border border-dashed border-slate-800 bg-[#0f1624] p-10 text-center">
            <h2 className="text-lg font-semibold text-slate-100">
              Tu bitácora aún no tiene sesiones importadas
            </h2>
            <p className="mt-1.5 text-sm text-slate-400">
              Sube tu primer reporte Excel o CSV de NinjaTrader 8 para ver tus
              KPIs, curva de equidad y el cubo analítico en acción.
            </p>
            <Link
              href="/importar"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              <UploadCloud className="h-4 w-4" />
              Ir a Carga NT8
            </Link>
          </section>
        ) : (
          <>
            <KpiCards
              kpis={data.kpis}
              fullWidth={!isFiltersOpen}
            />
            <AnalyticsCharts
              equityCurve={data.charts.equityCurve}
              comparativeEquity={data.charts.comparativeEquity}
              dailyPnl={data.charts.dailyPnl}
              hourlyPnl={data.charts.hourlyPnl}
              exitPnl={data.charts.exitPnl}
            />
            <TradingCubeGrid
              campaigns={data.campaigns}
              cubes={data.cubes}
              auditIncompleteDates={data.auditIncompleteDates}
              isExpanded={isGridExpanded}
              hasActiveSubModal={
                selectedCampaignId !== null || selectedSessionId !== null
              }
              onToggleExpand={() => setIsGridExpanded((prev) => !prev)}
              onCampaignDoubleClick={(camp) => setSelectedCampaignId(camp.id)}
              onSessionDoubleClick={(sessionId) =>
                setSelectedSessionId(sessionId)
              }
            />
          </>
        )}
      </div>

      {/* Expediente completo del Trade (Doble Clic en Campaña) */}
      {selectedCampaignId !== null && (
        <TradeDetailModal
          campaignId={selectedCampaignId}
          onClose={() => setSelectedCampaignId(null)}
          onUpdated={() => {
            void fetchFiltered(filters);
          }}
        />
      )}

      {/* Expediente completo del Día / Sesión (Doble Clic en Por Fecha) */}
      {selectedSessionId !== null && (
        <SessionDetailModal
          sessionId={selectedSessionId}
          onClose={() => setSelectedSessionId(null)}
          onUpdated={() => {
            void fetchFiltered(filters);
          }}
          onOpenCampaign={(campId) => setSelectedCampaignId(campId)}
        />
      )}
    </div>
  );
}
