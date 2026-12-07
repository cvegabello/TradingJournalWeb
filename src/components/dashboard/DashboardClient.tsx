'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Filter, RotateCcw, UploadCloud } from 'lucide-react';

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
  hourFrom: '',
  hourTo: '',
};

export function DashboardClient({
  initialData,
}: {
  initialData: AnalyticsDashboardResponse;
}) {
  const [data, setData] = useState<AnalyticsDashboardResponse>(initialData);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);
  const [isLoading, setIsLoading] = useState(false);
  const [isGridExpanded, setIsGridExpanded] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(
    null
  );
  const [selectedSessionId, setSelectedSessionId] = useState<number | null>(
    null
  );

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
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  function updateFilter<K extends keyof FilterState>(
    key: K,
    value: FilterState[K]
  ) {
    const updated: FilterState = { ...filters, [key]: value };
    if (key === 'strategyId') {
      updated.strategyVersionId = '';
    }
    setFilters(updated);
    void fetchFiltered(updated);
  }

  function resetFilters() {
    setFilters(EMPTY_FILTERS);
    void fetchFiltered(EMPTY_FILTERS);
  }

  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const hasAnyData =
    data.kpis.totalCampaigns > 0 ||
    data.kpis.zeroTradeDays > 0 ||
    Object.values(filters).some(Boolean);

  return (
    <div className="space-y-6">
      {/* Barra de Filtros Combinables */}
      <section className="rounded-xl border border-slate-800 bg-[#0f1624] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Filter className="h-3.5 w-3.5 text-sky-400" />
            <span>Filtros del Cubo Analítico</span>
            {isLoading && (
              <span className="text-[11px] font-normal text-sky-300">
                Actualizando...
              </span>
            )}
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
              Desde
            </label>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => updateFilter('dateFrom', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Hasta
            </label>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => updateFilter('dateTo', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Cuenta
            </label>
            <select
              value={filters.accountId}
              onChange={(e) => updateFilter('accountId', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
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
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Estrategia
            </label>
            <select
              value={filters.strategyId}
              onChange={(e) => updateFilter('strategyId', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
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
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Versión
            </label>
            <select
              value={filters.strategyVersionId}
              onChange={(e) => updateFilter('strategyVersionId', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Todas</option>
              {availableVersions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Instrumento
            </label>
            <select
              value={filters.instrument}
              onChange={(e) => updateFilter('instrument', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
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
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Dirección
            </label>
            <select
              value={filters.direction}
              onChange={(e) => updateFilter('direction', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">LONG + SHORT</option>
              <option value="LONG">LONG</option>
              <option value="SHORT">SHORT</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Setup
            </label>
            <select
              value={filters.setupName}
              onChange={(e) => updateFilter('setupName', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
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
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Motivo de Salida
            </label>
            <select
              value={filters.exitName}
              onChange={(e) => updateFilter('exitName', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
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
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Hora Desde (0–23)
            </label>
            <input
              type="number"
              min={0}
              max={23}
              placeholder="Ej. 9"
              value={filters.hourFrom}
              onChange={(e) => updateFilter('hourFrom', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Hora Hasta (0–23)
            </label>
            <input
              type="number"
              min={0}
              max={23}
              placeholder="Ej. 16"
              value={filters.hourTo}
              onChange={(e) => updateFilter('hourTo', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[10px] uppercase tracking-wider text-slate-400">
              Etiqueta (Tag)
            </label>
            <select
              value={filters.tag}
              onChange={(e) => updateFilter('tag', e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Todas</option>
              {data.filterOptions.tags.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {!hasAnyData ? (
        <section className="rounded-xl border border-dashed border-slate-800 bg-[#0f1624] p-10 text-center">
          <h2 className="text-base font-semibold text-slate-100">
            Tu bitácora aún no tiene sesiones importadas
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Sube tu primer reporte Excel o CSV de NinjaTrader 8 para ver tus
            KPIs, curva de equidad y el cubo analítico en acción.
          </p>
          <Link
            href="/importar"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
          >
            <UploadCloud className="h-4 w-4" />
            Ir a Carga NT8
          </Link>
        </section>
      ) : (
        <>
          <KpiCards kpis={data.kpis} compact={isGridExpanded} />
          {!isGridExpanded && (
            <AnalyticsCharts
              equityCurve={data.charts.equityCurve}
              dailyPnl={data.charts.dailyPnl}
              hourlyPnl={data.charts.hourlyPnl}
              exitPnl={data.charts.exitPnl}
            />
          )}
          <TradingCubeGrid
            campaigns={data.campaigns}
            cubes={data.cubes}
            isExpanded={isGridExpanded}
            onToggleExpand={() => setIsGridExpanded((prev) => !prev)}
            onCampaignDoubleClick={(camp) => setSelectedCampaignId(camp.id)}
            onSessionDoubleClick={(sessionId) =>
              setSelectedSessionId(sessionId)
            }
          />
        </>
      )}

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
