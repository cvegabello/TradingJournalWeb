'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Settings,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard y Cubo', icon: BarChart3 },
  { href: '/importar', label: 'Carga NT8', icon: UploadCloud },
  { href: '/configuracion', label: 'Catálogos', icon: Settings },
  { href: '/mantenimiento', label: 'Mantenimiento', icon: ShieldCheck },
];

export function Navbar() {
  const pathname = usePathname();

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
