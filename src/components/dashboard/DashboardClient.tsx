'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, UploadCloud } from 'lucide-react';

import type { AnalyticsDashboardResponse } from '@/lib/analytics';
import { KpiCards } from './KpiCards';
import { AnalyticsCharts } from './AnalyticsCharts';
import { TradingCubeGrid } from './TradingCubeGrid';
import { TradeDetailModal } from './TradeDetailModal';
import { SessionDetailModal } from './SessionDetailModal';
import {
  DashboardFiltersSidebar,
  EMPTY_DASHBOARD_FILTERS,
  type DashboardFilterState,
} from './DashboardFiltersSidebar';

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
  const [filters, setFilters] =
    useState<DashboardFilterState>(EMPTY_DASHBOARD_FILTERS);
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

  const activeFilterCount = useMemo(
    () => Object.values(filters).filter((v) => v.trim() !== '').length,
    [filters]
  );

  const fetchFiltered = useCallback(
    async (nextFilters: DashboardFilterState) => {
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
    },
    []
  );

  const handleRefreshPreservingFilters = useCallback(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    void fetchFiltered(filters);
  }, [fetchFiltered, filters]);

  const updateFilter = useCallback(
    <K extends keyof DashboardFilterState>(
      key: K,
      value: DashboardFilterState[K]
    ) => {
      setFilters((prev) => {
        const updated: DashboardFilterState = { ...prev, [key]: value };
        if (key === 'strategyId') {
          updated.strategyVersionId = '';
        }

        if (key === 'searchText') {
          if (searchDebounceRef.current) {
            clearTimeout(searchDebounceRef.current);
          }
          searchDebounceRef.current = setTimeout(() => {
            void fetchFiltered(updated);
          }, 250);
        } else {
          void fetchFiltered(updated);
        }

        return updated;
      });
    },
    [fetchFiltered]
  );

  const handleSubmitSearchEnter = useCallback(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    void fetchFiltered(filters);
  }, [fetchFiltered, filters]);

  const resetFilters = useCallback(() => {
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = null;
    }
    setFilters(EMPTY_DASHBOARD_FILTERS);
    void fetchFiltered(EMPTY_DASHBOARD_FILTERS);
  }, [fetchFiltered]);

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

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
      {/* PANEL LATERAL IZQUIERDO DE FILTROS (STICKY + COMPRIMIBLE) */}
      <DashboardFiltersSidebar
        mode="page"
        filters={filters}
        filterOptions={data.filterOptions}
        activeFilterCount={activeFilterCount}
        isOpen={isFiltersOpen}
        isLoading={isLoading}
        onToggleOpen={setIsFiltersOpen}
        onUpdateFilter={updateFilter}
        onSubmitSearchEnter={handleSubmitSearchEnter}
        onRefresh={handleRefreshPreservingFilters}
        onReset={resetFilters}
      />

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
              filterPanelProps={{
                filters,
                filterOptions: data.filterOptions,
                activeFilterCount,
                isLoading,
                onUpdateFilter: updateFilter,
                onSubmitSearchEnter: handleSubmitSearchEnter,
                onRefresh: handleRefreshPreservingFilters,
                onReset: resetFilters,
              }}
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
