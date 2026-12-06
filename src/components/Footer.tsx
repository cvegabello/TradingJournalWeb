import { APP_VERSION } from '@/lib/app-version';

export function Footer() {
  const envLabel = process.env.NODE_ENV === 'production' ? 'PROD' : 'DEV';

  return (
    <footer className="mt-8 border-t border-slate-800/70 py-6">
      <div className="mx-auto flex max-w-[1600px] flex-col items-center justify-center gap-2.5 px-4 text-center">
        <span className="inline-flex items-center rounded-full border border-violet-500/45 bg-violet-500/10 px-4 py-1 text-[11px] font-semibold tracking-[0.14em] text-violet-200 shadow-[0_0_18px_rgba(139,92,246,0.18)]">
          {APP_VERSION} · {envLabel}
        </span>
        <p className="text-xs text-slate-400">
          • Creado con <span aria-label="pasión">❤️</span> por{' '}
          <span className="font-medium text-sky-400">Carlos Vega</span> · 2026
        </p>
      </div>
    </footer>
  );
}
