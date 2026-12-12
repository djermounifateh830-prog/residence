import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Lock,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  ApartmentQuarterReadingItem,
  AppUser,
  BillingOverviewResponse,
  ProfilePermissions,
} from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import { getDelegateBlocForRole } from '../lib/permissions';
import { useI18n } from '../lib/i18n';

interface QuarterReadingsModalProps {
  isOpen: boolean;
  overview: BillingOverviewResponse | null;
  currentUser: AppUser;
  myPermissions: ProfilePermissions;
  authCred: AuthCredential;
  onSelectQuarterId: (quarterId: number) => void;
  onUpdated: (nextOverview: BillingOverviewResponse) => Promise<void>;
  onOpenDetails: () => void;
  onClose: () => void;
}

export function QuarterReadingsModal({
  isOpen,
  overview,
  currentUser,
  myPermissions,
  authCred,
  onSelectQuarterId,
  onUpdated,
  onOpenDetails,
  onClose,
}: QuarterReadingsModalProps) {
  const { t } = useI18n();
  const currentYear = new Date().getFullYear();
  const currentQuarter = Math.floor(new Date().getMonth() / 3) + 1;

  const [newYear, setNewYear] = useState(currentYear);
  const [newTrimestre, setNewTrimestre] = useState<1 | 2 | 3 | 4>(
    (currentQuarter >= 1 && currentQuarter <= 4 ? currentQuarter : 1) as
      | 1
      | 2
      | 3
      | 4
  );
  const [blocFilter, setBlocFilter] = useState<'TOUS' | 'A' | 'B' | 'C'>('TOUS');
  const [searchQuery, setSearchQuery] = useState('');
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeQuarter = overview?.activeQuarter ?? null;
  const readings = overview?.readings ?? [];

  useEffect(() => {
    if (!isOpen) return;
    const nextDrafts: Record<number, string> = {};
    for (const r of readings) {
      nextDrafts[r.apartmentId] = r.nouveauIndex ?? '';
    }
    setDrafts(nextDrafts);
    setConfirmFinalize(false);
    setError(null);
    setSuccessMsg(null);
  }, [isOpen, activeQuarter?.id, readings]);

  const delegateBloc = getDelegateBlocForRole(currentUser.role);
  const canEditQuarterSettings =
    currentUser.role === 'super_admin' ||
    myPermissions.canManageExpenses ||
    myPermissions.canEditApartments;
  const canFinalize =
    currentUser.role === 'super_admin' ||
    myPermissions.canManageExpenses ||
    myPermissions.canCollectPayments;

  const canEditReadingRow = (row: ApartmentQuarterReadingItem) => {
    if (!activeQuarter || activeQuarter.statut === 'cloture') return false;
    if (currentUser.role === 'super_admin') return true;
    if (myPermissions.canEditApartments || myPermissions.canValidateIndex) {
      return !delegateBloc || row.bloc === delegateBloc;
    }
    return false;
  };

  const filteredReadings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return readings.filter((r) => {
      if (blocFilter !== 'TOUS' && r.bloc !== blocFilter) return false;
      if (q) {
        return (
          r.numero.toLowerCase().includes(q) ||
          r.occupantNom.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [readings, blocFilter, searchQuery]);

  if (!isOpen) return null;

  const unitPriceNum = activeQuarter ? Number(activeQuarter.prixUnitaireDa) : 0;
  const partCommunsNum = activeQuarter
    ? Number(activeQuarter.partCommunsParLotDa)
    : 0;
  const partCommunsNonOccupeNum = activeQuarter
    ? Number(activeQuarter.partCommunsNonOccupeDa)
    : 0;

  const handleOpenOrCreateQuarter = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const next = await apiRequest<BillingOverviewResponse>(
        authCred,
        '/api/billing/quarters',
        {
          method: 'POST',
          body: JSON.stringify({
            annee: newYear,
            trimestre: newTrimestre,
            repartitionCommuns: 'occupes',
            tauxCommunsNonOccupe: 0,
          }),
        }
      );
      await onUpdated(next);
      setSuccessMsg(
        `${t('quarterPrefix')}${newTrimestre} ${newYear} · ${t('autoPrevHint')}`
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangeVacantTier = async (tier: 0 | 25 | 50 | 75 | 100) => {
    if (!activeQuarter || activeQuarter.statut === 'cloture') return;
    setSaving(true);
    setError(null);
    try {
      const next = await apiRequest<BillingOverviewResponse>(
        authCred,
        `/api/billing/quarters/${activeQuarter.id}/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            tauxCommunsNonOccupe: tier,
            repartitionCommuns: tier === 100 ? 'tous' : 'occupes',
          }),
        }
      );
      await onUpdated(next);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBatch = async () => {
    if (!activeQuarter) return;
    const entries = readings
      .filter((r) => {
        if (!canEditReadingRow(r)) return false;
        const val = (drafts[r.apartmentId] ?? '').trim();
        return val !== '' && val !== (r.nouveauIndex ?? '');
      })
      .map((r) => ({
        apartmentId: r.apartmentId,
        nouveauIndex: drafts[r.apartmentId]!.trim(),
      }));

    if (entries.length === 0) {
      setSuccessMsg(t('save'));
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const next = await apiRequest<BillingOverviewResponse>(
        authCred,
        `/api/billing/quarters/${activeQuarter.id}/readings`,
        {
          method: 'POST',
          body: JSON.stringify({ entries }),
        }
      );
      await onUpdated(next);
      setSuccessMsg(`${entries.length} ${t('readingsProgressLabel').replace(':', '')} ✓`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const handleFinalizeQuarter = async () => {
    if (!activeQuarter) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const next = await apiRequest<BillingOverviewResponse>(
        authCred,
        `/api/billing/quarters/${activeQuarter.id}/finalize`,
        { method: 'POST' }
      );
      setConfirmFinalize(false);
      await onUpdated(next);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const dirtyCount = readings.filter((r) => {
    if (!canEditReadingRow(r)) return false;
    const val = (drafts[r.apartmentId] ?? '').trim();
    return val !== '' && val !== (r.nouveauIndex ?? '');
  }).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={t('quarterManagerTitle')}
    >
      <div className="w-full max-w-full sm:max-w-3xl max-h-[94dvh] bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter">
        {/* En-tête */}
        <div className="bg-[#16324F] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 py-4 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold tracking-tight">
              {t('quarterManagerTitle')}
            </h2>
            <p className="text-xs text-sky-200/90 mt-0.5">
              {t('quarterManagerSub')}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {activeQuarter && (
              <button
                type="button"
                onClick={onOpenDetails}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-semibold text-white cursor-pointer"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>{t('detailsBtn')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-sky-100 hover:bg-white/10 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Barre ouverture / changement trimestre */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 dark:bg-slate-800/75 border-b border-slate-200 dark:border-slate-800 space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {overview && overview.quarters.length > 0 && activeQuarter && (
              <div className="flex items-center gap-2">
                <select
                  value={activeQuarter.id}
                  onChange={(e) => onSelectQuarterId(Number(e.target.value))}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-xs font-bold text-[#16324F] dark:text-slate-100 font-mono-tabular"
                >
                  {overview.quarters.map((q) => (
                    <option key={q.id} value={q.id}>
                      {t('quarterPrefix')}
                      {q.trimestre} {q.annee} ·{' '}
                      {q.statut === 'cloture'
                        ? t('quarterClosedStatus')
                        : t('quarterOpenStatus')}
                    </option>
                  ))}
                </select>
                <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
                  {t('unitPriceShort')}:{' '}
                  <strong className="text-[#16324F] dark:text-slate-100">
                    {activeQuarter.prixUnitaireDa} {t('currencyDa')}
                  </strong>
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={newTrimestre}
                onChange={(e) =>
                  setNewTrimestre(Number(e.target.value) as 1 | 2 | 3 | 4)
                }
                aria-label={t('quarterLabel')}
                className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-xs font-bold text-[#16324F] dark:text-slate-100"
              >
                {[1, 2, 3, 4].map((q) => (
                  <option key={q} value={q}>
                    {t('quarterPrefix')}
                    {q}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={2020}
                max={2100}
                value={newYear}
                onChange={(e) => setNewYear(Number(e.target.value))}
                aria-label={t('yearLabel')}
                className="w-20 min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-xs font-bold font-mono-tabular text-[#16324F] dark:text-slate-100"
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleOpenOrCreateQuarter}
                className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-xs font-semibold hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t('createOrOpenQuarterBtn')}</span>
              </button>
            </div>
          </div>

          {activeQuarter && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  {t('vacantCommonsTierLabel')}
                </span>
                <div className="inline-flex p-0.5 bg-slate-200/70 dark:bg-slate-900/70 rounded-lg gap-0.5">
                  {([0, 25, 50, 75, 100] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      disabled={
                        saving ||
                        !canEditQuarterSettings ||
                        activeQuarter.statut === 'cloture'
                      }
                      onClick={() => handleChangeVacantTier(tier)}
                      className={`px-2 py-1 rounded-md text-[11px] font-bold font-mono-tabular cursor-pointer transition-colors ${
                        activeQuarter.tauxCommunsNonOccupe === tier
                          ? 'bg-[#16324F] dark:bg-blue-600 text-white shadow-xs'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {tier}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="font-mono-tabular text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2">
                <span>
                  {t('commonShareShort')}:{' '}
                  <strong className="text-[#16324F] dark:text-slate-100">
                    {activeQuarter.partCommunsParLotDa} {t('currencyDa')}
                  </strong>
                </span>
                {activeQuarter.tauxCommunsNonOccupe > 0 &&
                  activeQuarter.tauxCommunsNonOccupe < 100 && (
                    <span className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold">
                      ({t('empty')} {activeQuarter.tauxCommunsNonOccupe}%:{' '}
                      {activeQuarter.partCommunsNonOccupeDa} {t('currencyDa')})
                    </span>
                  )}
              </div>
            </div>
          )}
        </div>

        {/* Corps liste des lots */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 space-y-3 bg-white dark:bg-slate-900">
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {!activeQuarter ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-200/70 dark:border-slate-700/70">
              {t('quarterNotOpenedYet')}
            </div>
          ) : (
            <>
              {unitPriceNum <= 0 && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs">
                  {t('noSourceBillWarning')}
                </div>
              )}

              {/* Recherche + filtre bloc */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="grid grid-cols-4 sm:inline-flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl gap-0.5">
                  {(['TOUS', 'A', 'B', 'C'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBlocFilter(b)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                        blocFilter === b
                          ? 'bg-[#16324F] dark:bg-blue-600 text-white'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {b === 'TOUS' ? t('all') : `${t('colBloc')} ${b}`}
                    </button>
                  ))}
                </div>

                <div className="relative sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('searchAptPlaceholder')}
                    className="w-full min-h-[38px] ps-9 pe-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                  />
                </div>
              </div>

              {/* Cartes mobiles / lignes compactes */}
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
                {filteredReadings.map((row) => {
                  const editable = canEditReadingRow(row);
                  const draftVal = drafts[row.apartmentId] ?? '';
                  const oldNum = Number(row.ancienIndex);
                  const newNum = draftVal.trim() !== '' ? Number(draftVal.replace(',', '.')) : NaN;
                  const coefNum = Number(row.coefficient || '1') || 1;
                  const liveConso =
                    Number.isFinite(newNum) && newNum >= oldNum
                      ? Math.max(0, (newNum - oldNum) * coefNum)
                      : Number(row.consoKwh);
                  const lotCommonsShare =
                    row.partCommunsPoids === 0
                      ? 0
                      : row.statutOccupation === 'occupe' ||
                          row.partCommunsPoids === 100
                        ? partCommunsNum
                        : partCommunsNonOccupeNum;
                  const liveBill = liveConso * unitPriceNum + lotCommonsShare;

                  return (
                    <div
                      key={row.apartmentId}
                      className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-[#16324F] dark:text-slate-100 font-mono-tabular text-sm">
                            {t('apptPrefix')} {row.numero}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            {t('colBloc')} {row.bloc} ·{' '}
                            {row.statutOccupation === 'occupe'
                              ? t('occupied')
                              : t('empty')}
                          </span>
                          {row.occupantNom && (
                            <span className="text-xs text-slate-600 dark:text-slate-300 truncate">
                              · {row.occupantNom}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5 flex flex-wrap items-center gap-x-2">
                          <span>
                            {t('prevAutoShort')}:{' '}
                            <strong className="text-slate-700 dark:text-slate-200">
                              {row.ancienIndex}
                            </strong>
                          </span>
                          <span>·</span>
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            {liveConso.toFixed(3)} kWh
                          </span>
                          <span>·</span>
                          <span className="font-semibold text-[#16324F] dark:text-slate-100">
                            {t('lotTotalShort')}: {liveBill.toFixed(2)}{' '}
                            {t('currencyDa')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <input
                          type="text"
                          inputMode="decimal"
                          disabled={!editable || saving}
                          value={draftVal}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [row.apartmentId]: e.target.value,
                            }))
                          }
                          placeholder={t('enterNewIndexPlaceholder')}
                          className="w-full sm:w-36 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold font-mono-tabular text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-slate-50 dark:bg-slate-950/70 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 disabled:opacity-60"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {confirmFinalize && (
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
                  <p className="text-xs font-bold text-amber-950 dark:text-amber-200">
                    {t('confirmFinalizeTitle')}
                  </p>
                  <p className="text-xs text-amber-900 dark:text-amber-200/90">
                    {t('confirmFinalizeDesc')}
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmFinalize(false)}
                      className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-medium cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleFinalizeQuarter}
                      className="min-h-[38px] px-4 rounded-xl bg-emerald-700 dark:bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                    >
                      {t('confirmFinalizeBtn')}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Pied d'actions */}
        {activeQuarter && activeQuarter.statut === 'ouvert' && (
          <div className="px-4 sm:px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              disabled={saving || dirtyCount === 0}
              onClick={handleSaveBatch}
              className="min-h-[44px] px-4 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-45 cursor-pointer"
            >
              {saving
                ? t('saving')
                : `${t('saveBatchReadingsBtn')}${dirtyCount > 0 ? ` (${dirtyCount})` : ''}`}
            </button>

            {canFinalize && (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmFinalize(true)}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-emerald-700 dark:border-emerald-600 text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/45 hover:bg-emerald-100 dark:hover:bg-emerald-950/70 text-xs sm:text-sm font-semibold disabled:opacity-45 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                <span>{t('finalizeQuarterBtn')}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
