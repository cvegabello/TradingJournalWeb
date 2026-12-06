'use client';

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import type {
  DailyPnlPoint,
  EquityPoint,
  ExitPnlPoint,
  HourlyPnlPoint,
} from '@/lib/analytics';

interface AnalyticsChartsProps {
  equityCurve: EquityPoint[];
  dailyPnl: DailyPnlPoint[];
  hourlyPnl: HourlyPnlPoint[];
  exitPnl: ExitPnlPoint[];
}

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
    <div className="flex h-56 items-center justify-center text-xs text-slate-500">
      {message}
    </div>
  );
}

export function AnalyticsCharts({
  equityCurve,
  dailyPnl,
  hourlyPnl,
  exitPnl,
}: AnalyticsChartsProps) {
  return (
    <section className="space-y-4">
      {/* Fila superior: Curva de Equidad + Drawdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* 1. Curva de Equidad Acumulada */}
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Curva de Equidad Acumulada
            </h2>
            <span className="text-[11px] text-slate-400">Por Campaña</span>
          </div>
          {equityCurve.length === 0 ? (
            <EmptyChart message="Sin campañas para graficar la curva de equidad." />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={equityCurve}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="equityGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="index"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                  />
                  <YAxis
                    tickFormatter={formatUsdShort}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                    width={58}
                  />
                  <ReferenceLine y={0} stroke="#475569" strokeDasharray="3 3" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as EquityPoint;
                      return (
                        <div className="rounded-lg border border-slate-700 bg-[#090d16] p-2.5 text-xs shadow-xl">
                          <div className="font-semibold text-slate-200">
                            {pt.label} · {pt.setupName}
                          </div>
                          <div className="mt-1 text-slate-400">{pt.entryTime}</div>
                          <div className="mt-1 flex justify-between gap-4 tabular-nums">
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
                    strokeWidth={2}
                    fill="url(#equityGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 2. Drawdown */}
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              Drawdown Histórico
            </h2>
            <span className="text-[11px] text-slate-400">
              Caída desde pico ($)
            </span>
          </div>
          {equityCurve.length === 0 ? (
            <EmptyChart message="Sin campañas para calcular el drawdown." />
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={equityCurve}
                  margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                >
                  <defs>
                    <linearGradient id="ddGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.05} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.35} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="index"
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                  />
                  <YAxis
                    tickFormatter={formatUsdShort}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                    width={58}
                  />
                  <ReferenceLine y={0} stroke="#475569" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as EquityPoint;
                      return (
                        <div className="rounded-lg border border-slate-700 bg-[#090d16] p-2.5 text-xs shadow-xl">
                          <div className="font-semibold text-slate-200">
                            {pt.label}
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
                    strokeWidth={2}
                    fill="url(#ddGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Fila inferior: PnL por Día, PnL por Hora, PnL por Motivo de Salida */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* 3. PnL por Día */}
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">PnL por Día</h2>
            <span className="text-[11px] text-slate-400">
              Incluye días $0.00
            </span>
          </div>
          {dailyPnl.length === 0 ? (
            <EmptyChart message="Sin días registrados." />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={dailyPnl}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="date"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                  />
                  <YAxis
                    tickFormatter={formatUsdShort}
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                    width={50}
                  />
                  <ReferenceLine y={0} stroke="#475569" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as DailyPnlPoint;
                      return (
                        <div className="rounded-lg border border-slate-700 bg-[#090d16] p-2.5 text-xs shadow-xl">
                          <div className="font-semibold text-slate-200">
                            {pt.date}
                          </div>
                          <div className="mt-1 tabular-nums">
                            {pt.isZeroTradeOnly ? (
                              <span className="text-amber-300">
                                Día $0.00 (Sin trades)
                              </span>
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
                                  PnL: {formatUsdExact(pt.netPnl)}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar dataKey="netPnl" radius={[4, 4, 0, 0]}>
                    {dailyPnl.map((entry) => (
                      <Cell
                        key={entry.date}
                        fill={
                          entry.netPnl >= 0 ? '#10b981' : '#f43f5e'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* 4. PnL por Hora del Día */}
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              PnL por Hora del Día
            </h2>
            <span className="text-[11px] text-slate-400">Hora de entrada</span>
          </div>
          {hourlyPnl.length === 0 ? (
            <EmptyChart message="Sin operaciones por franja horaria." />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={hourlyPnl}
                  margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                  />
                  <YAxis
                    tickFormatter={formatUsdShort}
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                    width={50}
                  />
                  <ReferenceLine y={0} stroke="#475569" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as HourlyPnlPoint;
                      return (
                        <div className="rounded-lg border border-slate-700 bg-[#090d16] p-2.5 text-xs shadow-xl">
                          <div className="font-semibold text-slate-200">
                            {pt.label}
                          </div>
                          <div className="mt-1 text-slate-400 tabular-nums">
                            Campañas: {pt.campaigns} · Win {pt.winRate}%
                          </div>
                          <div
                            className={`font-semibold tabular-nums ${
                              pt.netPnl >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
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
            </div>
          )}
        </div>

        {/* 5. PnL por Motivo de Salida */}
        <div className="rounded-xl border border-slate-800 bg-[#0f1624] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">
              PnL por Motivo de Salida
            </h2>
            <span className="text-[11px] text-slate-400">Nivel Patas</span>
          </div>
          {exitPnl.length === 0 ? (
            <EmptyChart message="Sin motivos de salida registrados." />
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={exitPnl}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 8, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis
                    type="number"
                    tickFormatter={formatUsdShort}
                    tick={{ fill: '#94a3b8', fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                  />
                  <YAxis
                    type="category"
                    dataKey="exitName"
                    width={110}
                    tick={{ fill: '#cbd5e1', fontSize: 10 }}
                    tickLine={false}
                    axisLine={{ stroke: '#1e293b' }}
                  />
                  <ReferenceLine x={0} stroke="#475569" />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const pt = payload[0].payload as ExitPnlPoint;
                      return (
                        <div className="rounded-lg border border-slate-700 bg-[#090d16] p-2.5 text-xs shadow-xl">
                          <div className="font-semibold text-slate-200">
                            {pt.exitName}
                          </div>
                          <div className="mt-1 text-slate-400 tabular-nums">
                            Patas: {pt.legsCount} · Win {pt.winRate}%
                          </div>
                          <div
                            className={`font-semibold tabular-nums ${
                              pt.netPnl >= 0
                                ? 'text-emerald-400'
                                : 'text-rose-400'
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
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
