'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Settings, UploadCloud, Activity } from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard y Cubo', icon: BarChart3 },
  { href: '/importar', label: 'Carga NT8', icon: UploadCloud },
  { href: '/configuracion', label: 'Catálogos', icon: Settings },
];

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#0b111e]/95 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 text-slate-100">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
              <Activity className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight">
                Trading Journal Web
              </span>
              <span className="block text-[11px] text-slate-400">
                Mesa NT8 · MES / ES
              </span>
            </div>
          </Link>

          <nav className="flex items-center gap-1">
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
                  className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    isActive
                      ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
          <span>SQLite Local · Modo WAL</span>
        </div>
      </div>
    </header>
  );
}
