'use client';

import { useMemo } from 'react';
import {
  Filter,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Search,
} from 'lucide-react';

import type { AnalyticsDashboardResponse } from '@/lib/analytics';

export interface DashboardFilterState {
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

export const EMPTY_DASHBOARD_FILTERS: DashboardFilterState = {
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

interface DashboardFiltersSidebarProps {
  filters: DashboardFilterState;
  filterOptions: AnalyticsDashboardResponse['filterOptions'];
  activeFilterCount: number;
  isOpen: boolean;
  isLoading: boolean;
  mode?: 'page' | 'modal';
  onToggleOpen: (open: boolean) => void;
  onUpdateFilter: <K extends keyof DashboardFilterState>(
    key: K,
    value: DashboardFilterState[K]
  ) => void;
  onSubmitSearchEnter: () => void;
  onRefresh: () => void;
  onReset: () => void;
}

export function DashboardFiltersSidebar({
  filters,
  filterOptions,
  activeFilterCount,
  isOpen,
  isLoading,
  mode = 'page',
  onToggleOpen,
  onUpdateFilter,
  onSubmitSearchEnter,
  onRefresh,
  onReset,
}: DashboardFiltersSidebarProps) {
  const availableVersions = useMemo(() => {
    if (!filters.strategyId) {
      return filterOptions.strategies.flatMap((s) =>
        s.versions.map((v) => ({
          ...v,
          label: `${s.codeName} (${v.versionTag})`,
        }))
      );
    }
    const found = filterOptions.strategies.find(
      (s) => String(s.id) === filters.strategyId
    );
    return (found?.versions ?? []).map((v) => ({
      ...v,
      label: v.versionTag,
    }));
  }, [filterOptions.strategies, filters.strategyId]);

  const labelClass =
    'mb-1 block text-xs font-medium uppercase tracking-wider text-slate-400';
  const controlClass =
    'w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 focus:border-sky-500 focus:outline-none';

  const isModal = mode === 'modal';

  if (!isOpen) {
    return (
      <aside
        className={
          isModal
            ? 'flex w-full shrink-0 items-center justify-between rounded-xl border border-slate-800 bg-[#0b111e] p-2.5 md:h-full md:w-12 md:flex-col md:justify-start md:gap-4 md:py-3.5'
            : 'flex w-full shrink-0 items-center justify-between rounded-xl border border-slate-800 bg-[#0f1624] p-3 lg:sticky lg:top-20 lg:w-14 lg:flex-col lg:justify-start lg:gap-4 lg:py-4'
        }
      >
        <button
          type="button"
          onClick={() => onToggleOpen(true)}
          title="Expandir panel de filtros"
          className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-slate-200 transition hover:border-sky-500/40 hover:text-sky-300"
        >
          <PanelLeftOpen className="h-4 w-4" />
          <span
            className={`text-xs font-semibold ${isModal ? 'md:hidden' : 'lg:hidden'}`}
          >
            Mostrar Filtros
          </span>
        </button>

        <div
          className={`flex items-center gap-1.5 ${
            isModal ? 'md:flex-col' : 'lg:flex-col'
          }`}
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
          onClick={onRefresh}
          disabled={isLoading}
          title="Refrescar datos conservando filtros actuales"
          className="rounded-lg border border-slate-700 bg-slate-800/80 p-2 text-sky-300 transition hover:border-sky-500/50 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
        </button>

        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onReset}
            title="Limpiar filtros"
            className="rounded-lg border border-slate-700 p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
      </aside>
    );
  }

  return (
    <aside
      className={
        isModal
          ? 'flex max-h-[300px] w-full shrink-0 flex-col rounded-xl border border-slate-800 bg-[#0b111e] md:h-full md:max-h-full md:w-[290px] xl:w-[310px]'
          : 'w-full shrink-0 rounded-xl border border-slate-800 bg-[#0f1624] lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100vh-6rem)] lg:w-[300px] lg:flex-col xl:w-[320px]'
      }
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <Filter className="h-4 w-4 text-sky-400" />
          <span>Filtros</span>
          {activeFilterCount > 0 && (
            <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-xs font-semibold text-sky-300">
              {activeFilterCount}
            </span>
          )}
          {isLoading && (
            <span className="text-xs font-normal text-sky-300">···</span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={onReset}
              title="Limpiar todos los filtros"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Limpiar
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleOpen(false)}
            title="Comprimir panel de filtros"
            className="rounded-lg border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 transition hover:border-sky-500/40 hover:text-sky-300"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div
        className={`space-y-3 p-4 overflow-y-auto ${
          isModal ? 'min-h-0 flex-1' : ''
        }`}
      >
        {/* Buscador texto libre en Notas y Log */}
        <div>
          <label className={labelClass}>Buscar en Notas / Log</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={filters.searchText}
              onChange={(e) => onUpdateFilter('searchText', e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onSubmitSearchEnter();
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
              onChange={(e) => onUpdateFilter('dateFrom', e.target.value)}
              className={controlClass}
            />
          </div>
          <div>
            <label className={labelClass}>Hasta</label>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => onUpdateFilter('dateTo', e.target.value)}
              className={controlClass}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>Cuenta</label>
          <select
            value={filters.accountId}
            onChange={(e) => onUpdateFilter('accountId', e.target.value)}
            className={controlClass}
          >
            <option value="">Todas</option>
            {filterOptions.accounts.map((a) => (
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
            onChange={(e) => onUpdateFilter('strategyId', e.target.value)}
            className={controlClass}
          >
            <option value="">Todas</option>
            {filterOptions.strategies.map((s) => (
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
              onUpdateFilter('strategyVersionId', e.target.value)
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
              onChange={(e) => onUpdateFilter('instrument', e.target.value)}
              className={controlClass}
            >
              <option value="">Todos</option>
              {filterOptions.instruments.map((inst) => (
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
              onChange={(e) => onUpdateFilter('direction', e.target.value)}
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
            onChange={(e) => onUpdateFilter('setupName', e.target.value)}
            className={controlClass}
          >
            <option value="">Todos</option>
            {filterOptions.setups.map((setup) => (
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
            onChange={(e) => onUpdateFilter('exitName', e.target.value)}
            className={controlClass}
          >
            <option value="">Todos</option>
            {filterOptions.exitNames.map((ex) => (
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
            onChange={(e) => onUpdateFilter('tag', e.target.value)}
            className={controlClass}
          >
            <option value="">Todas</option>
            {filterOptions.tags.map((t) => (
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
              onChange={(e) => onUpdateFilter('hourFrom', e.target.value)}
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
              onChange={(e) => onUpdateFilter('hourTo', e.target.value)}
              className={controlClass}
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
