import { useEffect, useMemo, useState } from 'react';
import { Building2, X } from 'lucide-react';
import { AuthCredential, apiRequest } from '../lib/api';
import { BlocCode, BlocRange } from '../lib/residence';
import { useI18n } from '../lib/i18n';

interface BlocDistributionModalProps {
  isOpen: boolean;
  blocRanges: BlocRange[];
  totalLots: number;
  authCred: AuthCredential;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

interface BlocRowState {
  bloc: BlocCode;
  countStr: string;
  startStr: string;
  endStr: string;
}

function parseNonNegInt(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  return Number(raw.trim());
}

export function BlocDistributionModal({
  isOpen,
  blocRanges,
  totalLots,
  authCred,
  onClose,
  onSuccess,
}: BlocDistributionModalProps) {
  const { t } = useI18n();
  const [rows, setRows] = useState<BlocRowState[]>([
    { bloc: 'A', countStr: '11', startStr: '29', endStr: '39' },
    { bloc: 'B', countStr: '12', startStr: '40', endStr: '51' },
    { bloc: 'C', countStr: '13', startStr: '52', endStr: '64' },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let fallbackStart = 29;
    const nextRows: BlocRowState[] = (['A', 'B', 'C'] as const).map((b) => {
      const found = blocRanges.find((r) => r.bloc === b);
      const count = found ? found.count : 0;
      const start =
        found && found.count > 0 && found.start > 0 ? found.start : fallbackStart;
      const end = count > 0 ? start + count - 1 : 0;
      fallbackStart = (end > 0 ? end : start) + 1;
      return {
        bloc: b,
        countStr: String(count),
        startStr: count > 0 ? String(start) : String(start),
        endStr: count > 0 ? String(end) : '',
      };
    });
    setRows(nextRows);
    setError(null);
  }, [blocRanges, isOpen]);

  const parsedData = useMemo(() => {
    let total = 0;
    const seen = new Set<number>();
    const configs: Array<{ bloc: BlocCode; count: number; startNumero: number }> = [];

    for (const r of rows) {
      const count = parseNonNegInt(r.countStr);
      if (count === null || count < 0 || count > 200) {
        return {
          total,
          valid: false,
          message: `Bloc ${r.bloc} : indiquez un nombre d’appartements valide (0 à 200).`,
          configs,
        };
      }

      total += count;

      if (count === 0) {
        configs.push({ bloc: r.bloc, count: 0, startNumero: 1 });
        continue;
      }

      const start = parseNonNegInt(r.startStr);
      const end = parseNonNegInt(r.endStr);

      if (start === null || start < 1) {
        return {
          total,
          valid: false,
          message: `Bloc ${r.bloc} : indiquez le numéro de départ (« Commence »).`,
          configs,
        };
      }
      if (end === null || end < start) {
        return {
          total,
          valid: false,
          message: `Bloc ${r.bloc} : le numéro de fin (« Finit ») doit être supérieur ou égal à ${start}.`,
          configs,
        };
      }

      for (let i = 0; i < count; i++) {
        const n = start + i;
        if (seen.has(n)) {
          return {
            total,
            valid: false,
            message: `Chevauchement : l’appartement N° ${n} apparaît dans plusieurs blocs.`,
            configs,
          };
        }
        seen.add(n);
      }

      configs.push({ bloc: r.bloc, count, startNumero: start });
    }

    if (total < 1) {
      return {
        total,
        valid: false,
        message: 'La résidence doit contenir au moins 1 appartement.',
        configs,
      };
    }

    return { total, valid: true, message: null, configs };
  }, [rows]);

  if (!isOpen) return null;

  const handleCountChange = (bloc: BlocCode, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '');
    setRows((prev) =>
      prev.map((r) => {
        if (r.bloc !== bloc) return r;
        const count = parseNonNegInt(clean);
        const start = parseNonNegInt(r.startStr);
        let nextEnd = r.endStr;
        if (count === 0) {
          nextEnd = '';
        } else if (count !== null && start !== null && start >= 1) {
          nextEnd = String(start + count - 1);
        }
        return { ...r, countStr: clean, endStr: nextEnd };
      })
    );
  };

  const handleStartChange = (bloc: BlocCode, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '');
    setRows((prev) =>
      prev.map((r) => {
        if (r.bloc !== bloc) return r;
        const count = parseNonNegInt(r.countStr);
        const start = parseNonNegInt(clean);
        let nextEnd = r.endStr;
        if (count !== null && count > 0 && start !== null && start >= 1) {
          nextEnd = String(start + count - 1);
        }
        return { ...r, startStr: clean, endStr: nextEnd };
      })
    );
  };

  const handleEndChange = (bloc: BlocCode, raw: string) => {
    const clean = raw.replace(/[^\d]/g, '');
    setRows((prev) =>
      prev.map((r) => {
        if (r.bloc !== bloc) return r;
        const start = parseNonNegInt(r.startStr);
        const end = parseNonNegInt(clean);
        let nextCount = r.countStr;
        if (clean === '') {
          nextCount = '0';
        } else if (start !== null && start >= 1 && end !== null && end >= start) {
          nextCount = String(end - start + 1);
        }
        return { ...r, endStr: clean, countStr: nextCount };
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsedData.valid) {
      setError(parsedData.message);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/apartments/reconfigure-blocs', {
        method: 'POST',
        body: JSON.stringify({ blocs: parsedData.configs }),
      });
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Répartition des appartements par bloc"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-full sm:max-w-xl max-h-[90dvh] bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
      >
        {/* En-tête fixe */}
        <div className="shrink-0 bg-[#16324F] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 pt-2.5 pb-3.5 sm:py-3.5 text-white shadow-sm">
          <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-sky-200/90 font-medium">
                {t('blocModalSub')} · {totalLots} {t('lotsUnit')}
              </p>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{t('blocModalTitle')}</span>
              </h2>
            </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
          </div>
        </div>

        {/* Corps défilant */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-5 py-4 space-y-3.5 bg-white dark:bg-slate-900">
          {(error || parsedData.message) && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 dark:bg-rose-950/45 border border-red-200 dark:border-rose-800/70 text-red-800 dark:text-rose-200 text-xs sm:text-sm"
            >
              {error || parsedData.message}
            </div>
          )}

          {/* En-tête de colonnes sur desktop */}
          <div className="hidden sm:grid sm:grid-cols-12 gap-2.5 px-3 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <div className="col-span-3">{t('colBloc')}</div>
            <div className="col-span-3">{t('blocCountCol')}</div>
            <div className="col-span-3">{t('blocStartCol')}</div>
            <div className="col-span-3">{t('blocEndCol')}</div>
          </div>

          <div className="space-y-2.5">
            {rows.map((r) => {
              const countNum = parseNonNegInt(r.countStr) ?? 0;
              return (
                <div
                  key={r.bloc}
                  className="p-3 rounded-2xl bg-slate-50/90 dark:bg-slate-800/75 dark:border dark:border-slate-700/70 grid grid-cols-12 gap-2.5 items-center"
                >
                  <div className="col-span-12 sm:col-span-3 flex sm:flex-col items-baseline sm:items-start justify-between">
                    <span className="text-sm font-bold text-[#16324F] dark:text-slate-100">
                      {t('colBloc')} {r.bloc}
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('blocModalSub')}
                    </span>
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="sm:hidden block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {t('blocCountCol')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={r.countStr}
                      onChange={(e) => handleCountChange(r.bloc, e.target.value)}
                      placeholder="10"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="sm:hidden block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {t('blocStartCol')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={countNum === 0}
                      value={r.startStr}
                      onChange={(e) => handleStartChange(r.bloc, e.target.value)}
                      placeholder="29"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
                    />
                  </div>

                  <div className="col-span-4 sm:col-span-3">
                    <label className="sm:hidden block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                      {t('blocEndCol')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={countNum === 0}
                      value={r.endStr}
                      onChange={(e) => handleEndChange(r.bloc, e.target.value)}
                      placeholder="38"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control disabled:bg-slate-100 dark:disabled:bg-slate-800/50 disabled:text-slate-400 dark:disabled:text-slate-500 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-xs sm:text-sm px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/75 dark:border dark:border-slate-700/70">
            <span className="text-slate-600 dark:text-slate-400 font-medium">
              {t('totalResidence')}
            </span>
            <span className="font-mono-tabular font-bold text-[#16324F] dark:text-slate-100">
              {parsedData.total} {t('lotsUnit')}
            </span>
          </div>
        </div>

        {/* Pied de page fixe : boutons toujours accessibles */}
        <div className="shrink-0 px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium shadow-control hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={saving || !parsedData.valid}
            className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-sm font-semibold shadow-md shadow-[#16324F]/20 hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            {saving ? t('saving') : t('save')}
          </button>
        </div>
      </form>
    </div>
  );
}
