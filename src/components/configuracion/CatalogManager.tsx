'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Cpu,
  Edit3,
  Plus,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';

import type { AccountType } from '@/db/schema';
import type {
  AccountWithCount,
  StrategyVersionWithCount,
  StrategyWithVersions,
} from '@/lib/catalogs';

interface CatalogManagerProps {
  initialAccounts: AccountWithCount[];
  initialStrategies: StrategyWithVersions[];
}

const ACCOUNT_TYPE_BADGE: Record<AccountType, string> = {
  PLAYBACK: 'bg-amber-500/15 text-amber-300 ring-amber-500/30',
  SIM: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
  PROP: 'bg-violet-500/15 text-violet-300 ring-violet-500/30',
  LIVE: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
};

const ACCOUNT_TYPE_LABEL: Record<AccountType, string> = {
  PLAYBACK: 'Playback',
  SIM: 'Simulación',
  PROP: 'Fondeo / Prop',
  LIVE: 'Live Real',
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(value);
}

export function CatalogManager({
  initialAccounts,
  initialStrategies,
}: CatalogManagerProps) {
  const [activeTab, setActiveTab] = useState<'strategies' | 'accounts'>('strategies');
  const [accountsList, setAccountsList] = useState<AccountWithCount[]>(initialAccounts);
  const [strategiesList, setStrategiesList] =
    useState<StrategyWithVersions[]>(initialStrategies);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  // Estado formulario Cuenta
  const [showAccountForm, setShowAccountForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState<AccountWithCount | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('PLAYBACK');
  const [accBalance, setAccBalance] = useState('50000');
  const [accNotes, setAccNotes] = useState('');

  // Estado formulario Estrategia
  const [showStrategyForm, setShowStrategyForm] = useState(false);
  const [editingStrategy, setEditingStrategy] =
    useState<StrategyWithVersions | null>(null);
  const [stratCode, setStratCode] = useState('');
  const [stratDisplay, setStratDisplay] = useState('');
  const [stratDesc, setStratDesc] = useState('');
  const [stratInitVersion, setStratInitVersion] = useState('v1.0');

  // Estado formulario Versión
  const [versionModalStrategyId, setVersionModalStrategyId] = useState<number | null>(
    null
  );
  const [editingVersion, setEditingVersion] =
    useState<StrategyVersionWithCount | null>(null);
  const [verTag, setVerTag] = useState('');
  const [verActive, setVerActive] = useState(true);
  const [verParams, setVerParams] = useState('');
  const [verChangelog, setVerChangelog] = useState('');

  async function refreshCatalogs() {
    const [accRes, stratRes] = await Promise.all([
      fetch('/api/accounts', { cache: 'no-store' }),
      fetch('/api/strategies', { cache: 'no-store' }),
    ]);
    if (accRes.ok) {
      const data = await accRes.json();
      setAccountsList(data.accounts ?? []);
    }
    if (stratRes.ok) {
      const data = await stratRes.json();
      setStrategiesList(data.strategies ?? []);
    }
  }

  async function handleSeedDefaults() {
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/catalogs/seed', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error cargando catálogo base.');

      await refreshCatalogs();
      const s = data.summary;
      setFeedback({
        type: 'success',
        text: `Catálogo base aplicado: ${s.createdAccounts} cuenta(s), ${s.createdStrategies} estrategia(s) y ${s.createdVersions} versión(es) nuevas.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error inesperado.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  // --- Handlers de Cuentas ---
  function openNewAccount() {
    setEditingAccount(null);
    setAccName('');
    setAccType('PLAYBACK');
    setAccBalance('50000');
    setAccNotes('');
    setShowAccountForm(true);
  }

  function openEditAccount(acc: AccountWithCount) {
    setEditingAccount(acc);
    setAccName(acc.name);
    setAccType(acc.accountType);
    setAccBalance(String(acc.initialBalance));
    setAccNotes(acc.notes ?? '');
    setShowAccountForm(true);
  }

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    setFeedback(null);
    try {
      const payload = {
        name: accName,
        accountType: accType,
        initialBalance: Number(accBalance || 0),
        notes: accNotes,
      };
      const res = editingAccount
        ? await fetch(`/api/accounts/${editingAccount.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/accounts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la cuenta.');

      await refreshCatalogs();
      setShowAccountForm(false);
      setFeedback({
        type: 'success',
        text: editingAccount
          ? `Cuenta "${data.account.name}" actualizada.`
          : `Cuenta "${data.account.name}" creada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar la cuenta.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteAccount(acc: AccountWithCount) {
    if (!confirm(`¿Eliminar la cuenta "${acc.name}"?`)) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/accounts/${acc.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo eliminar la cuenta.');
      await refreshCatalogs();
      setFeedback({ type: 'success', text: `Cuenta "${acc.name}" eliminada.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al eliminar la cuenta.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  // --- Handlers de Estrategias ---
  function openNewStrategy() {
    setEditingStrategy(null);
    setStratCode('');
    setStratDisplay('');
    setStratDesc('');
    setStratInitVersion('v1.0');
    setShowStrategyForm(true);
  }

  function openEditStrategy(strat: StrategyWithVersions) {
    setEditingStrategy(strat);
    setStratCode(strat.codeName);
    setStratDisplay(strat.displayName);
    setStratDesc(strat.description ?? '');
    setStratInitVersion('');
    setShowStrategyForm(true);
  }

  async function handleSaveStrategy(e: React.FormEvent) {
    e.preventDefault();
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = editingStrategy
        ? await fetch(`/api/strategies/${editingStrategy.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              codeName: stratCode,
              displayName: stratDisplay,
              description: stratDesc,
            }),
          })
        : await fetch('/api/strategies', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              codeName: stratCode,
              displayName: stratDisplay,
              description: stratDesc,
              initialVersionTag: stratInitVersion,
            }),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la estrategia.');

      await refreshCatalogs();
      setShowStrategyForm(false);
      setFeedback({
        type: 'success',
        text: editingStrategy
          ? `Estrategia "${data.strategy.codeName}" actualizada.`
          : `Estrategia "${data.strategy.codeName}" creada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar la estrategia.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteStrategy(strat: StrategyWithVersions) {
    if (!confirm(`¿Eliminar la estrategia "${strat.codeName}" y todas sus versiones?`)) {
      return;
    }
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/strategies/${strat.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo eliminar la estrategia.');
      await refreshCatalogs();
      setFeedback({
        type: 'success',
        text: `Estrategia "${strat.codeName}" eliminada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al eliminar la estrategia.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  // --- Handlers de Versiones ---
  function openNewVersion(strategyId: number) {
    setVersionModalStrategyId(strategyId);
    setEditingVersion(null);
    setVerTag('');
    setVerActive(true);
    setVerParams('{\n  "Contracts": 2\n}');
    setVerChangelog('');
  }

  function openEditVersion(ver: StrategyVersionWithCount) {
    setVersionModalStrategyId(ver.strategyId);
    setEditingVersion(ver);
    setVerTag(ver.versionTag);
    setVerActive(ver.isActive);
    setVerParams(ver.defaultParamsJson ?? '');
    setVerChangelog(ver.changelog ?? '');
  }

  function handleFormatVersionJson() {
    if (!verParams.trim()) return;
    try {
      const parsed = JSON.parse(verParams);
      setVerParams(JSON.stringify(parsed, null, 2));
      setFeedback(null);
    } catch {
      setFeedback({
        type: 'error',
        text: 'El JSON de parámetros base tiene un error de sintaxis.',
      });
    }
  }

  async function handleSaveVersion(e: React.FormEvent) {
    e.preventDefault();
    if (!versionModalStrategyId) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = editingVersion
        ? await fetch(`/api/versions/${editingVersion.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              versionTag: verTag,
              isActive: verActive,
              defaultParamsJson: verParams,
              changelog: verChangelog,
            }),
          })
        : await fetch('/api/versions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              strategyId: versionModalStrategyId,
              versionTag: verTag,
              isActive: verActive,
              defaultParamsJson: verParams,
              changelog: verChangelog,
            }),
          });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo guardar la versión.');

      await refreshCatalogs();
      setVersionModalStrategyId(null);
      setEditingVersion(null);
      setFeedback({
        type: 'success',
        text: `Versión "${data.version.versionTag}" guardada correctamente.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al guardar la versión.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleActivateVersion(ver: StrategyVersionWithCount) {
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/versions/${ver.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: true }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo activar la versión.');
      await refreshCatalogs();
      setFeedback({
        type: 'success',
        text: `Versión "${ver.versionTag}" marcada como activa por defecto.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al activar versión.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  async function handleDeleteVersion(ver: StrategyVersionWithCount) {
    if (!confirm(`¿Eliminar la versión "${ver.versionTag}"?`)) return;
    setIsBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/versions/${ver.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo eliminar la versión.');
      await refreshCatalogs();
      setFeedback({
        type: 'success',
        text: `Versión "${ver.versionTag}" eliminada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al eliminar versión.',
      });
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-[#0f1624] p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-100">
            Configuración y Catálogos NT8
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Administra tus cuentas, estrategias y versiones activas por defecto
            para agilizar la carga automática de reportes NinjaTrader 8.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSeedDefaults}
          disabled={isBusy}
          className="inline-flex items-center gap-2 rounded-lg border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-50"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Cargar catálogo base NT8
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-xs ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-300'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pestañas */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('strategies')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'strategies'
              ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <Cpu className="h-4 w-4" />
          Estrategias y Versiones ({strategiesList.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-medium transition ${
            activeTab === 'accounts'
              ? 'bg-sky-500/15 text-sky-300 ring-1 ring-sky-500/30'
              : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
          }`}
        >
          <Wallet className="h-4 w-4" />
          Cuentas ({accountsList.length})
        </button>
      </div>

      {/* SECCIÓN ESTRATEGIAS Y VERSIONES */}
      {activeTab === 'strategies' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              Usa en <strong className="text-slate-200">Código NT8</strong> el
              nombre exacto de la columna <code className="text-sky-300">Strategy</code>{' '}
              del Excel (ej. <code className="text-slate-300">Tick610_CascadaVegaES</code>).
            </p>
            <button
              type="button"
              onClick={openNewStrategy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Nueva Estrategia
            </button>
          </div>

          {showStrategyForm && (
            <form
              onSubmit={handleSaveStrategy}
              className="rounded-xl border border-sky-500/30 bg-[#111a2b] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  {editingStrategy ? 'Editar Estrategia' : 'Registrar Nueva Estrategia'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowStrategyForm(false)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Código exacto NT8 *
                  </label>
                  <input
                    required
                    value={stratCode}
                    onChange={(e) => setStratCode(e.target.value)}
                    placeholder="Tick610_CascadaVegaES"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Nombre visible *
                  </label>
                  <input
                    required
                    value={stratDisplay}
                    onChange={(e) => setStratDisplay(e.target.value)}
                    placeholder="Cascada Vega ES"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                {!editingStrategy && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-300">
                      Versión inicial activa (opcional)
                    </label>
                    <input
                      value={stratInitVersion}
                      onChange={(e) => setStratInitVersion(e.target.value)}
                      placeholder="v9.0"
                      className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}
                <div className={editingStrategy ? 'md:col-span-2' : ''}>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Descripción
                  </label>
                  <input
                    value={stratDesc}
                    onChange={(e) => setStratDesc(e.target.value)}
                    placeholder="Lógica de entradas y reglas principales..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStrategyForm(false)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  Guardar Estrategia
                </button>
              </div>
            </form>
          )}

          {strategiesList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#0f1624] p-8 text-center text-sm text-slate-400">
              No hay estrategias registradas todavía. Crea una manualmente o haz
              clic en <strong className="text-sky-300">Cargar catálogo base NT8</strong>.
            </div>
          ) : (
            <div className="grid gap-4">
              {strategiesList.map((strat) => (
                <div
                  key={strat.id}
                  className="rounded-xl border border-slate-800 bg-[#0f1624] p-5"
                >
                  <div className="flex flex-col gap-3 border-b border-slate-800/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-100">
                          {strat.displayName}
                        </h3>
                        <code className="rounded bg-slate-900 px-2 py-0.5 text-xs text-sky-300 ring-1 ring-slate-800">
                          {strat.codeName}
                        </code>
                        <span className="text-xs text-slate-500">
                          {strat.sessionCount} sesión(es)
                        </span>
                      </div>
                      {strat.description && (
                        <p className="mt-1 text-xs text-slate-400">
                          {strat.description}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openNewVersion(strat.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Versión
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditStrategy(strat)}
                        className="rounded-lg border border-slate-700 p-1.5 text-slate-300 hover:bg-slate-800"
                        title="Editar estrategia"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={strat.sessionCount > 0 || isBusy}
                        onClick={() => handleDeleteStrategy(strat)}
                        className="rounded-lg border border-slate-700 p-1.5 text-rose-400 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-35"
                        title={
                          strat.sessionCount > 0
                            ? 'Tiene sesiones asociadas'
                            : 'Eliminar estrategia'
                        }
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Versiones */}
                  <div className="mt-4 space-y-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Versiones ({strat.versions.length})
                    </span>
                    {strat.versions.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Sin versiones creadas aún.
                      </p>
                    ) : (
                      <div className="grid gap-2.5 md:grid-cols-2">
                        {strat.versions.map((ver) => (
                          <div
                            key={ver.id}
                            className={`rounded-lg border p-3.5 transition ${
                              ver.isActive
                                ? 'border-emerald-500/40 bg-emerald-500/5'
                                : 'border-slate-800 bg-slate-900/50'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm font-semibold text-slate-100">
                                  {ver.versionTag}
                                </span>
                                {ver.isActive ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 ring-1 ring-emerald-500/30">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Activa por defecto
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleActivateVersion(ver)}
                                    className="rounded-full border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300"
                                  >
                                    Marcar como activa
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditVersion(ver)}
                                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200"
                                  title="Editar versión"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={ver.sessionCount > 0 || isBusy}
                                  onClick={() => handleDeleteVersion(ver)}
                                  className="rounded p-1 text-rose-400 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-35"
                                  title={
                                    ver.sessionCount > 0
                                      ? 'Tiene sesiones asociadas'
                                      : 'Eliminar versión'
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            {ver.changelog && (
                              <p className="mt-1.5 text-xs text-slate-400">
                                {ver.changelog}
                              </p>
                            )}

                            {ver.defaultParamsJson && (
                              <pre className="mt-2 max-h-28 overflow-auto rounded bg-[#090d16] p-2 text-[11px] font-mono text-sky-200/90 ring-1 ring-slate-800">
                                {ver.defaultParamsJson}
                              </pre>
                            )}

                            <div className="mt-2 text-[11px] text-slate-500">
                              {ver.sessionCount} sesión(es) registrada(s)
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SECCIÓN CUENTAS */}
      {activeTab === 'accounts' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">
              El nombre debe coincidir con la columna{' '}
              <code className="text-sky-300">Account</code> de NinjaTrader 8 (ej.{' '}
              <code className="text-slate-300">Playback101</code>,{' '}
              <code className="text-slate-300">Sim101</code>).
            </p>
            <button
              type="button"
              onClick={openNewAccount}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Nueva Cuenta
            </button>
          </div>

          {showAccountForm && (
            <form
              onSubmit={handleSaveAccount}
              className="rounded-xl border border-sky-500/30 bg-[#111a2b] p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-100">
                  {editingAccount ? 'Editar Cuenta' : 'Registrar Nueva Cuenta'}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAccountForm(false)}
                  className="text-slate-400 hover:text-slate-200"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Nombre en NT8 *
                  </label>
                  <input
                    required
                    value={accName}
                    onChange={(e) => setAccName(e.target.value)}
                    placeholder="Playback101"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Tipo de cuenta *
                  </label>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value as AccountType)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  >
                    <option value="PLAYBACK">Playback / Replay</option>
                    <option value="SIM">Simulación (Sim101)</option>
                    <option value="PROP">Fondeo / Prop</option>
                    <option value="LIVE">Live Real</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Balance inicial (USD)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={accBalance}
                    onChange={(e) => setAccBalance(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs tabular-nums text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Notas
                  </label>
                  <input
                    value={accNotes}
                    onChange={(e) => setAccNotes(e.target.value)}
                    placeholder="Detalles de la cuenta o reglas de riesgo..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAccountForm(false)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isBusy}
                  className="rounded-lg bg-sky-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  Guardar Cuenta
                </button>
              </div>
            </form>
          )}

          {accountsList.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-[#0f1624] p-8 text-center text-sm text-slate-400">
              No hay cuentas registradas todavía. Crea una manualmente o usa{' '}
              <strong className="text-sky-300">Cargar catálogo base NT8</strong>.
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#0f1624]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Cuenta</th>
                    <th className="px-4 py-3 font-medium">Tipo</th>
                    <th className="px-4 py-3 font-medium">Balance Inicial</th>
                    <th className="px-4 py-3 font-medium">Sesiones</th>
                    <th className="px-4 py-3 font-medium">Notas</th>
                    <th className="px-4 py-3 text-right font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {accountsList.map((acc) => (
                    <tr key={acc.id} className="hover:bg-slate-800/30">
                      <td className="px-4 py-3 font-semibold text-slate-100">
                        {acc.name}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ${
                            ACCOUNT_TYPE_BADGE[acc.accountType]
                          }`}
                        >
                          {ACCOUNT_TYPE_LABEL[acc.accountType]}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-200">
                        {formatCurrency(acc.initialBalance)}
                      </td>
                      <td className="px-4 py-3 tabular-nums text-slate-400">
                        {acc.sessionCount}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-slate-400">
                        {acc.notes || '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditAccount(acc)}
                            className="rounded p-1.5 text-slate-300 hover:bg-slate-800"
                            title="Editar cuenta"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={acc.sessionCount > 0 || isBusy}
                            onClick={() => handleDeleteAccount(acc)}
                            className="rounded p-1.5 text-rose-400 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:opacity-35"
                            title={
                              acc.sessionCount > 0
                                ? 'Tiene sesiones asociadas'
                                : 'Eliminar cuenta'
                            }
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* MODAL VERSIÓN */}
      {versionModalStrategyId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handleSaveVersion}
            className="w-full max-w-lg space-y-4 rounded-xl border border-slate-700 bg-[#0f1624] p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                {editingVersion
                  ? `Editar Versión ${editingVersion.versionTag}`
                  : 'Nueva Versión de Estrategia'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setVersionModalStrategyId(null);
                  setEditingVersion(null);
                }}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Tag de versión *
                </label>
                <input
                  required
                  value={verTag}
                  onChange={(e) => setVerTag(e.target.value)}
                  placeholder="v9.0"
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-slate-100 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <div className="flex items-end pb-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={verActive}
                    onChange={(e) => setVerActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500 focus:ring-emerald-500"
                  />
                  Marcar como activa por defecto
                </label>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Notas / Changelog
              </label>
              <input
                value={verChangelog}
                onChange={(e) => setVerChangelog(e.target.value)}
                placeholder="Ajuste de filtro EMA200 y BE global..."
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">
                  Parámetros base (JSON opcional)
                </label>
                <button
                  type="button"
                  onClick={handleFormatVersionJson}
                  className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:text-sky-300"
                >
                  <Code2 className="h-3 w-3" />
                  Formatear JSON
                </button>
              </div>
              <textarea
                rows={5}
                value={verParams}
                onChange={(e) => setVerParams(e.target.value)}
                placeholder={'{\n  "Contracts": 2\n}'}
                className="w-full rounded-lg border border-slate-700 bg-[#090d16] p-3 font-mono text-xs text-sky-200 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setVersionModalStrategyId(null);
                  setEditingVersion(null);
                }}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isBusy}
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                Guardar Versión
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
