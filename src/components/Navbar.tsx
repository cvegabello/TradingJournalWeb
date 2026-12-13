'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  ScrollText,
  Settings,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard y Cubo', icon: BarChart3 },
  { href: '/importar', label: 'Carga NT8', icon: UploadCloud },
  { href: '/logs-ingesta', label: 'Logs de Ingesta', icon: ScrollText },
  { href: '/configuracion', label: 'Catálogos', icon: Settings },
  { href: '/mantenimiento', label: 'Mantenimiento', icon: ShieldCheck },
];

export function Navbar() {
  const pathname = usePathname();
  const [recentFailures24h, setRecentFailures24h] = useState(0);

  useEffect(() => {
    let active = true;
    const loadFailuresSummary = async () => {
      try {
        const res = await fetch('/api/ingest/logs?summaryOnly=1', {
          cache: 'no-store',
        });
        if (!res.ok) return;
        const data = (await res.json()) as { recentFailures24h?: number };
        if (active && typeof data.recentFailures24h === 'number') {
          setRecentFailures24h(data.recentFailures24h);
        }
      } catch {
        // Silenciar errores transitorios de polling en barra superior
      }
    };

    void loadFailuresSummary();
    const timer = setInterval(() => {
      void loadFailuresSummary();
    }, 60_000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b111e]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[2400px] items-center justify-between px-5 lg:px-8">
        <div className="flex items-center gap-6 lg:gap-8">
          <Link href="/" className="flex items-center gap-3 text-slate-100">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <Activity className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-base font-semibold tracking-tight">
                Trading Journal Web
              </span>
              <span className="block text-xs text-slate-400">
                Mesa NT8 · MES / ES
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1.5">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === '/'
                  ? pathname === '/'
                  : pathname.startsWith(item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.href === '/logs-ingesta' && recentFailures24h > 0 && (
                    <span
                      className="rounded-full bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-bold leading-none text-rose-300 ring-1 ring-rose-500/40"
                      title={`${recentFailures24h} fallo(s) de ingesta en las últimas 24 h`}
                    >
                      {recentFailures24h}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-400" />
          <span>SQLite Local · Modo WAL</span>
        </div>
      </div>
    </header>
  );
}
