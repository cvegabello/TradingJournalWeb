'use client';

import {
  Activity,
  Award,
  CalendarDays,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';

import type { DashboardKpis } from '@/lib/analytics';

function formatUsd(value: number, showPlus = false): string {
  const sign = value < 0 ? '-' : showPlus && value > 0 ? '+' : '';
  return `${sign}$${Math.abs(value).toFixed(2)}`;
}

export function KpiCards({
  kpis,
  compact = false,
  fullWidth = false,
}: {
  kpis: DashboardKpis;
  compact?: boolean;
  fullWidth?: boolean;
}) {
  const isNetPositive = kpis.netPnl >= 0;
  const isExpectancyPositive = kpis.expectancy >= 0;

  const gridClass = fullWidth
    ? 'grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6'
    : 'grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6';

  const cardClass = compact
    ? 'rounded-xl border border-slate-800 bg-[#0f1624] px-3.5 py-2.5'
    : 'rounded-xl border border-slate-800 bg-[#0f1624] p-5';
  const titleClass = compact
    ? 'flex items-center justify-between text-xs font-medium text-slate-400'
    : 'flex items-center justify-between text-sm font-medium text-slate-400';
  const valueClass = compact
    ? 'mt-1 text-xl font-bold tabular-nums tracking-tight'
    : 'mt-2 text-3xl font-bold tabular-nums tracking-tight';
  const subClass = compact
    ? 'mt-0.5 truncate text-xs tabular-nums text-slate-400'
    : 'mt-1.5 text-xs tabular-nums text-slate-400';
  const iconClass = compact ? 'h-4 w-4' : 'h-5 w-5';

  return (
    <section className={gridClass}>
      {/* 1. PnL Neto */}
      <div className={cardClass}>
        <div className={titleClass}>
          <span>PnL Neto</span>
          {isNetPositive ? (
            <TrendingUp className={`${iconClass} text-emerald-400`} />
          ) : (
            <TrendingDown className={`${iconClass} text-rose-400`} />
          )}
        </div>
        <div
          className={`${valueClass} ${
            isNetPositive ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {formatUsd(kpis.netPnl, true)}
        </div>
        <p className={subClass}>
          Bruto {formatUsd(kpis.grossPnl)} · Com. {formatUsd(kpis.totalCommission)}
        </p>
      </div>

      {/* 2. Win Rate % */}
      <div className={cardClass}>
        <div className={titleClass}>
          <span>Win Rate (Campañas)</span>
          <Award className={`${iconClass} text-sky-400`} />
        </div>
        <div className={`${valueClass} text-slate-100`}>
          {kpis.winRate.toFixed(1)}%
        </div>
        <p className={subClass}>
          {kpis.winningCampaigns}G / {kpis.losingCampaigns}P ·{' '}
          {kpis.totalCampaigns} camp. ({kpis.totalLegs} patas)
        </p>
      </div>

      {/* 3. Profit Factor */}
      <div className={cardClass}>
        <div className={titleClass}>
          <span>Profit Factor</span>
          <Scale className={`${iconClass} text-violet-400`} />
        </div>
        <div className={`${valueClass} text-slate-100`}>
          {kpis.profitFactorLabel}
        </div>
        <p className={subClass}>
          Prom G {formatUsd(kpis.avgWin)} · Prom P {formatUsd(kpis.avgLoss)}
        </p>
      </div>

      {/* 4. Expectancy */}
      <div className={cardClass}>
        <div className={titleClass}>
          <span>Expectancy</span>
          <Activity className={`${iconClass} text-amber-400`} />
        </div>
        <div
          className={`${valueClass} ${
            isExpectancyPositive ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {formatUsd(kpis.expectancy, true)}
        </div>
        <p className={subClass}>Esperanza matemática por campaña</p>
      </div>

      {/* 5. Max Drawdown */}
      <div className={cardClass}>
        <div className={titleClass}>
          <span>Max Drawdown</span>
          <TrendingDown className={`${iconClass} text-rose-400`} />
        </div>
        <div className={`${valueClass} text-rose-400`}>
          {kpis.maxDrawdown > 0 ? `-${formatUsd(kpis.maxDrawdown)}` : '$0.00'}
        </div>
        <p className={subClass}>Caída máx. desde pico acumulado</p>
      </div>

      {/* 6. Días Activos vs $0.00 */}
      <div className={cardClass}>
        <div className={titleClass}>
          <span>Días Activos / $0.00</span>
          <CalendarDays className={`${iconClass} text-emerald-400`} />
        </div>
        <div className={`${valueClass} text-slate-100`}>
          {kpis.activeDays}{' '}
          <span
            className={`${
              compact ? 'text-sm' : 'text-lg'
            } font-medium text-slate-400`}
          >
            / {kpis.zeroTradeDays}
          </span>
        </div>
        <p className={subClass}>
          Prom. activo {formatUsd(kpis.avgPnlPerActiveDay)} · Corrido{' '}
          {formatUsd(kpis.avgPnlPerTrackedDay)}
        </p>
      </div>
    </section>
  );
}
