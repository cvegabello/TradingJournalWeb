'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Maximize2, Minimize2, X } from 'lucide-react';

import type {
  ComparativeEquityData,
  ComparativeEquityPoint,
  DailyPnlPoint,
  EquityPoint,
  ExitPnlPoint,
  HourlyPnlPoint,
  TimeGranularity,
} from '@/lib/analytics';
import {
  aggregateDailyPnlByGranularity,
  TIME_GRANULARITY_OPTIONS,
  type DailyChartPeriodPoint,
} from '@/lib/pivot-cube';

interface AnalyticsChartsProps {
  equityCurve: EquityPoint[];
  comparativeEquity: ComparativeEquityData;
  dailyPnl: DailyPnlPoint[];
  hourlyPnl: HourlyPnlPoint[];
  exitPnl: ExitPnlPoint[];
}

type ChartId = 'equity' | 'drawdown' | 'daily' | 'hourly' | 'exit';

const CHART_TITLES: Record<ChartId, string> = {
  equity: 'Curva de Equidad Acumulada',
  drawdown: 'Drawdown Histórico',
  daily: 'PnL por Día',
  hourly: 'PnL por Hora del Día',
  exit: 'PnL por Motivo de Salida',
};

const STRATEGY_COLORS = [
  '#38bdf8', // sky
  '#f59e0b', // amber
  '#a78bfa', // violet
  '#f472b6', // pink
  '#22d3ee', // cyan
  '#fb923c', // orange
];

function formatUsdShort(val: number) {
  const sign = val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toFixed(0)}`;
}

function formatUsdExact(val: number) {
  const sign = val < 0 ? '-' : '';
  return `${sign}$${Math.abs(val).toFixed(2)}`;
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-full min-h-[220px] items-center justify-center text-sm text-slate-500">
      {message}
    </div>
  );
}

interface ContextMenuState {
  chartId: ChartId;
  x: number;
  y: number;
}

export function AnalyticsCharts({
  equityCurve,
  comparativeEquity,
  dailyPnl,
  hourlyPnl,
  exitPnl,
}: AnalyticsChartsProps) {
  const [equityMode, setEquityMode] = useState<'combined' | 'comparative'>(
    'combined'
  );
  const [dailyGranularity, setDailyGranularity] =
    useState<TimeGranularity>('daily');
  const [maximizedChart, setMaximizedChart] = useState<ChartId | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const periodPnlData = useMemo(
    () => aggregateDailyPnlByGranularity(dailyPnl, dailyGranularity),
    [dailyPnl, dailyGranularity]
  );

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (contextMenu) {
          setContextMenu(null);
          return;
        }
        if (maximizedChart) {
          setMaximizedChart(null);
        }
      }
    };
    const handleDismissMenu = () => setContextMenu(null);

    window.addEventListener('keydown', handleKeyDown);
    if (contextMenu) {
      window.addEventListener('click', handleDismissMenu);
      window.addEventListener('scroll', handleDismissMenu, true);
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('click', handleDismissMenu);
      window.removeEventListener('scroll', handleDismissMenu, true);
    };
  }, [maximizedChart, contextMenu]);

  const handleOpenContextMenu = (
    e: React.MouseEvent,
    chartId: ChartId
  ) => {
    e.preventDefault();
    const menuWidth = 220;
    const menuHeight = chartId === 'equity' ? 96 : 56;
    const clampedX = Math.min(e.clientX, window.innerWidth - menuWidth - 12);
    const clampedY = Math.min(e.clientY, window.innerHeight - menuHeight - 12);
    setContextMenu({
      chartId,
      x: Math.max(12, clampedX),
      y: Math.max(12, clampedY),
    });
  };

  const renderEquityToggle = (compact = false) => (
    <div
      className={`inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 ${
        compact ? 'text-xs' : 'text-sm'
      }`}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setEquityMode('combined')}
        className={`rounded-md px-2.5 py-1 font-medium transition ${
          equityMode === 'combined'
            ? 'bg-emerald-500/20 text-emerald-300'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        Combinada
      </button>
      <button
        type="button"
        onClick={() => setEquityMode('comparative')}
        className={`rounded-md px-2.5 py-1 font-medium transition ${
          equityMode === 'comparative'
            ? 'bg-sky-500/20 text-sky-300'
            : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        Comparativa
      </button>
    </div>
  );

  const renderDailyGranularityToggle = (compact = false) => (
    <div
      className={`inline-flex flex-wrap rounded-lg border border-slate-800 bg-slate-900 p-0.5 ${
        compact ? 'text-[11px]' : 'text-xs'
      }`}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {TIME_GRANULARITY_OPTIONS.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => setDailyGranularity(opt.id)}
          className={`rounded-md font-medium transition ${
            compact ? 'px-2 py-0.5' : 'px-2.5 py-1'
          } ${
            dailyGranularity === opt.id
              ? 'bg-sky-500/20 text-sky-300'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );

  const renderChartBody = (chartId: ChartId, isMax: boolean) => {
    const tickFontSize = isMax ? 14 : 12;
    const tooltipTextClass = isMax ? 'text-base' : 'text-sm';
    const strokeW = isMax ? 3 : 2.5;
    const yAxisNumWidth = isMax ? 76 : 62;
    const suffix = isMax ? 'max' : 'card';

    if (chartId === 'equity') {
      if (equityCurve.length === 0) {
        return (
          <EmptyChart message="Sin campañas para graficar la curva de equidad." />
        );
      }

      if (equityMode === 'combined') {
        return (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={equityCurve}
              margin={{ top: 12, right: 18, left: 4, bottom: 4 }}
            >
              <defs>
                <linearGradient
                  id={`equityGrad-${suffix}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis
                dataKey="index"
                tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
                tickLine={false}
                axisLine={{ stroke: '#1e293b' }}
              />
              <YAxis
                tickFormatter={formatUsdShort}
                tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
                tickLine={false}
                axisLine={{ stroke: '#1e293b' }}
                width={yAxisNumWidth}
              />
              <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const pt = payload[0].payload as EquityPoint;
                  return (
                    <div
                      className={`rounded-lg border border-slate-700 bg-[#090d16] p-3.5 shadow-xl ${tooltipTextClass}`}
                    >
                      <div className="font-semibold text-slate-200">
                        {pt.label} · {pt.setupName}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">
                        {pt.entryTime}
                      </div>
                      <div className="mt-1.5 flex justify-between gap-4 tabular-nums">
                        <span className="text-slate-400">Trade:</span>
                        <span
                          className={
                            pt.tradePnl >= 0
                              ? 'text-emerald-400'
                              : 'text-rose-400'
                          }
                        >
                          {formatUsdExact(pt.tradePnl)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-4 tabular-nums">
                        <span className="text-slate-400">Equidad:</span>
                        <span className="font-semibold text-sky-300">
                          {formatUsdExact(pt.equity)}
                        </span>
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="equity"
                stroke="#10b981"
                strokeWidth={strokeW}
                fill={`url(#equityGrad-${suffix})`}
              />
            </AreaChart>
          </ResponsiveContainer>
        );
      }

      return (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={comparativeEquity.points}
            margin={{ top: 12, right: 18, left: 4, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="index"
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
            />
            <YAxis
              tickFormatter={formatUsdShort}
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
              width={yAxisNumWidth}
            />
            <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const pt = payload[0].payload as ComparativeEquityPoint;
                return (
                  <div
                    className={`space-y-1 rounded-lg border border-slate-700 bg-[#090d16] p-3.5 shadow-xl ${tooltipTextClass}`}
                  >
                    <div className="font-semibold text-slate-200">
                      {pt.label} · {pt.strategyCode}
                    </div>
                    <div className="text-xs text-slate-400">
                      {pt.setupName} ({formatUsdExact(pt.tradePnl)})
                    </div>
                    <div className="space-y-1 border-t border-slate-800 pt-1.5 tabular-nums">
                      <div className="flex justify-between gap-4">
                        <span className="font-medium text-emerald-300">
                          Combinado:
                        </span>
                        <span className="font-semibold text-emerald-300">
                          {formatUsdExact(pt.Combinado)}
                        </span>
                      </div>
                      {comparativeEquity.strategies.map((code, idx) => (
                        <div key={code} className="flex justify-between gap-4">
                          <span
                            style={{
                              color:
                                STRATEGY_COLORS[idx % STRATEGY_COLORS.length],
                            }}
                          >
                            {code}:
                          </span>
                          <span className="font-medium text-slate-100">
                            {formatUsdExact(Number(pt[code] ?? 0))}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }}
            />
            <Legend
              wrapperStyle={{
                fontSize: isMax ? '14px' : '12px',
                color: '#cbd5e1',
              }}
            />
            <Line
              type="monotone"
              dataKey="Combinado"
              stroke="#10b981"
              strokeWidth={isMax ? 3.5 : 3}
              dot={false}
            />
            {comparativeEquity.strategies.map((code, idx) => (
              <Line
                key={code}
                type="monotone"
                dataKey={code}
                stroke={STRATEGY_COLORS[idx % STRATEGY_COLORS.length]}
                strokeWidth={isMax ? 2.5 : 2}
                dot={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      );
    }

    if (chartId === 'drawdown') {
      if (equityCurve.length === 0) {
        return <EmptyChart message="Sin campañas para calcular el drawdown." />;
      }
      return (
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={equityCurve}
            margin={{ top: 12, right: 18, left: 4, bottom: 4 }}
          >
            <defs>
              <linearGradient
                id={`ddGrad-${suffix}`}
                x1="0"
                y1="0"
                x2="0"
                y2="1"
              >
                <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.05} />
                <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.35} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="index"
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
            />
            <YAxis
              tickFormatter={formatUsdShort}
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
              width={yAxisNumWidth}
            />
            <ReferenceLine y={0} stroke="#475569" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const pt = payload[0].payload as EquityPoint;
                return (
                  <div
                    className={`rounded-lg border border-slate-700 bg-[#090d16] p-3.5 shadow-xl ${tooltipTextClass}`}
                  >
                    <div className="font-semibold text-slate-200">
                      {pt.label} · {pt.setupName}
                    </div>
                    <div className="mt-1 flex justify-between gap-4 tabular-nums">
                      <span className="text-slate-400">Drawdown:</span>
                      <span className="font-semibold text-rose-400">
                        {formatUsdExact(pt.drawdown)}
                      </span>
                    </div>
                  </div>
                );
              }}
            />
            <Area
              type="monotone"
              dataKey="drawdown"
              stroke="#f43f5e"
              strokeWidth={strokeW}
              fill={`url(#ddGrad-${suffix})`}
            />
          </AreaChart>
        </ResponsiveContainer>
      );
    }

    if (chartId === 'daily') {
      if (periodPnlData.length === 0) {
        return <EmptyChart message="Sin días registrados." />;
      }
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={periodPnlData}
            margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="label"
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
            />
            <YAxis
              tickFormatter={formatUsdShort}
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
              width={isMax ? 72 : 58}
            />
            <ReferenceLine y={0} stroke="#475569" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const pt = payload[0].payload as DailyChartPeriodPoint;
                return (
                  <div
                    className={`rounded-lg border border-slate-700 bg-[#090d16] p-3.5 shadow-xl ${tooltipTextClass}`}
                  >
                    <div className="font-semibold text-slate-200">
                      {pt.label}
                    </div>
                    <div className="mt-1 space-y-0.5 tabular-nums">
                      <div className="text-xs text-slate-400">
                        Días: {pt.activeDays} activos · {pt.zeroTradeDays} en
                        $0.00
                      </div>
                      {pt.isZeroTradeOnly ? (
                        <div className="text-amber-300">
                          Período $0.00 (Sin trades)
                        </div>
                      ) : (
                        <>
                          <div className="text-slate-400">
                            Campañas: {pt.campaigns}
                          </div>
                          <div
                            className={
                              pt.netPnl >= 0
                                ? 'font-semibold text-emerald-400'
                                : 'font-semibold text-rose-400'
                            }
                          >
                            PnL Período: {formatUsdExact(pt.netPnl)}
                          </div>
                        </>
                      )}
                      <div className="border-t border-slate-800 pt-1 text-xs">
                        <span className="text-slate-400">Acumulado: </span>
                        <span
                          className={`font-semibold ${
                            pt.cumulativePeriodPnl >= 0
                              ? 'text-sky-300'
                              : 'text-rose-300'
                          }`}
                        >
                          {formatUsdExact(pt.cumulativePeriodPnl)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="netPnl" radius={[4, 4, 0, 0]}>
              {periodPnlData.map((entry) => (
                <Cell
                  key={entry.key}
                  fill={entry.netPnl >= 0 ? '#10b981' : '#f43f5e'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    if (chartId === 'hourly') {
      if (hourlyPnl.length === 0) {
        return <EmptyChart message="Sin operaciones por franja horaria." />;
      }
      return (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={hourlyPnl}
            margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis
              dataKey="label"
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
            />
            <YAxis
              tickFormatter={formatUsdShort}
              tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
              tickLine={false}
              axisLine={{ stroke: '#1e293b' }}
              width={isMax ? 72 : 58}
            />
            <ReferenceLine y={0} stroke="#475569" />
            <Tooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const pt = payload[0].payload as HourlyPnlPoint;
                return (
                  <div
                    className={`rounded-lg border border-slate-700 bg-[#090d16] p-3.5 shadow-xl ${tooltipTextClass}`}
                  >
                    <div className="font-semibold text-slate-200">
                      {pt.label}
                    </div>
                    <div className="mt-1 tabular-nums text-slate-400">
                      Campañas: {pt.campaigns} · Win {pt.winRate}%
                    </div>
                    <div
                      className={`font-semibold tabular-nums ${
                        pt.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      PnL: {formatUsdExact(pt.netPnl)}
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="netPnl" radius={[4, 4, 0, 0]}>
              {hourlyPnl.map((entry) => (
                <Cell
                  key={entry.hour}
                  fill={entry.netPnl >= 0 ? '#38bdf8' : '#f43f5e'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      );
    }

    // exit
    if (exitPnl.length === 0) {
      return <EmptyChart message="Sin motivos de salida registrados." />;
    }
    return (
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={exitPnl}
          layout="vertical"
          margin={{ top: 6, right: 20, left: 10, bottom: 4 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
          <XAxis
            type="number"
            tickFormatter={formatUsdShort}
            tick={{ fill: '#94a3b8', fontSize: tickFontSize }}
            tickLine={false}
            axisLine={{ stroke: '#1e293b' }}
          />
          <YAxis
            type="category"
            dataKey="exitName"
            width={isMax ? 190 : 130}
            tick={{ fill: '#cbd5e1', fontSize: tickFontSize }}
            tickLine={false}
            axisLine={{ stroke: '#1e293b' }}
          />
          <ReferenceLine x={0} stroke="#475569" />
          <Tooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const pt = payload[0].payload as ExitPnlPoint;
              return (
                <div
                  className={`rounded-lg border border-slate-700 bg-[#090d16] p-3.5 shadow-xl ${tooltipTextClass}`}
                >
                  <div className="font-semibold text-slate-200">
                    {pt.exitName}
                  </div>
                  <div className="mt-1 tabular-nums text-slate-400">
                    Patas: {pt.legsCount} · Win {pt.winRate}%
                  </div>
                  <div
                    className={`font-semibold tabular-nums ${
                      pt.netPnl >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    PnL: {formatUsdExact(pt.netPnl)}
                  </div>
                </div>
              );
            }}
          />
          <Bar dataKey="netPnl" radius={[0, 4, 4, 0]}>
            {exitPnl.map((entry) => (
              <Cell
                key={entry.exitName}
                fill={entry.netPnl >= 0 ? '#10b981' : '#f43f5e'}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  };

  const renderChartCard = (
    chartId: ChartId,
    subtitle: string,
    heightClass: string,
    extraHeaderControls?: React.ReactNode
  ) => (
    <div
      onContextMenu={(e) => handleOpenContextMenu(e, chartId)}
      className="group rounded-xl border border-slate-800 bg-[#0f1624] p-5 transition hover:border-slate-700"
    >
      <div
        onDoubleClick={() => setMaximizedChart(chartId)}
        title="Doble clic en encabezado o clic derecho para maximizar gráfica"
        className="mb-3 flex flex-wrap items-center justify-between gap-2 select-none cursor-default"
      >
        <div>
          <h2 className="text-base font-semibold text-slate-100">
            {CHART_TITLES[chartId]}
          </h2>
          <span className="text-xs text-slate-400">{subtitle}</span>
        </div>

        <div className="flex items-center gap-2">
          {extraHeaderControls}
          <button
            type="button"
            onClick={() => setMaximizedChart(chartId)}
            title="Maximizar gráfica"
            aria-label={`Maximizar ${CHART_TITLES[chartId]}`}
            className="rounded-lg border border-slate-800 bg-slate-900/80 p-1.5 text-slate-400 transition hover:border-sky-500/40 hover:bg-slate-800 hover:text-sky-300"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className={`${heightClass} w-full`}>
        {renderChartBody(chartId, false)}
      </div>
    </div>
  );

  const getChartSubtitle = (chartId: ChartId): string => {
    switch (chartId) {
      case 'equity':
        return equityMode === 'combined'
          ? 'Total combinado por Campaña'
          : 'Superpuesta por Estrategia vs Combinado';
      case 'drawdown':
        return 'Caída desde pico ($)';
      case 'daily': {
        const granLabel =
          TIME_GRANULARITY_OPTIONS.find((t) => t.id === dailyGranularity)
            ?.label ?? 'Diaria';
        return `Agrupación: ${granLabel} · Incluye días $0.00`;
      }
      case 'hourly':
        return 'Hora de entrada';
      case 'exit':
        return 'Nivel Patas';
    }
  };

  return (
    <section className="space-y-4">
      {/* Fila superior: Curva de Equidad + Drawdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        {renderChartCard(
          'equity',
          getChartSubtitle('equity'),
          'h-72',
          renderEquityToggle(true)
        )}
        {renderChartCard('drawdown', getChartSubtitle('drawdown'), 'h-72')}
      </div>

      {/* Fila inferior: PnL por Día, PnL por Hora, PnL por Motivo de Salida */}
      <div className="grid gap-4 lg:grid-cols-3">
        {renderChartCard(
          'daily',
          getChartSubtitle('daily'),
          'h-64',
          renderDailyGranularityToggle(true)
        )}
        {renderChartCard('hourly', getChartSubtitle('hourly'), 'h-64')}
        {renderChartCard('exit', getChartSubtitle('exit'), 'h-64')}
      </div>

      {/* Menú contextual con clic derecho sobre cualquier gráfica */}
      {contextMenu && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-56 rounded-xl border border-slate-700 bg-[#0d1422] p-1.5 shadow-2xl"
        >
          <button
            type="button"
            onClick={() => {
              setMaximizedChart(contextMenu.chartId);
              setContextMenu(null);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-100 transition hover:bg-sky-500/20 hover:text-sky-300"
          >
            <Maximize2 className="h-4 w-4 text-sky-400" />
            <span>Maximizar gráfica</span>
          </button>
          {contextMenu.chartId === 'equity' && (
            <button
              type="button"
              onClick={() => {
                setEquityMode((prev) =>
                  prev === 'combined' ? 'comparative' : 'combined'
                );
                setContextMenu(null);
              }}
              className="mt-0.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <span>
                {equityMode === 'combined'
                  ? 'Cambiar a modo Comparativa'
                  : 'Cambiar a modo Combinada'}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Visor Maximizado de Gráfica (~94vw x 86vh) */}
      {maximizedChart && (
        <div
          onClick={() => setMaximizedChart(null)}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex h-[86vh] w-[94vw] max-w-[1920px] flex-col rounded-2xl border border-slate-700 bg-[#0f1624] p-6 shadow-2xl"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-100">
                  {CHART_TITLES[maximizedChart]}
                </h2>
                <p className="text-sm text-slate-400">
                  {getChartSubtitle(maximizedChart)} · Pulsa{' '}
                  <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-slate-300">
                    Esc
                  </kbd>{' '}
                  para volver
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {maximizedChart === 'equity' && renderEquityToggle(false)}
                {maximizedChart === 'daily' &&
                  renderDailyGranularityToggle(false)}
                <button
                  type="button"
                  onClick={() => setMaximizedChart(null)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-rose-500/40 hover:bg-slate-800 hover:text-white"
                >
                  <Minimize2 className="h-4 w-4" />
                  <span>Cerrar (Esc)</span>
                  <X className="h-4 w-4 opacity-70" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 w-full">
              {renderChartBody(maximizedChart, true)}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
