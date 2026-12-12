import { useEffect, useState } from 'react';
import { Check, Coins, Wallet } from 'lucide-react';
import { AppUser, ProfilePermissions, ResidenceTreasurySummary } from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';

interface TreasuryViewProps {
  currentUser: AppUser;
  myPermissions: ProfilePermissions;
  authCred: AuthCredential;
  treasury: ResidenceTreasurySummary | null;
  onUpdated: () => Promise<void>;
}

function splitSignedAmount(raw: string | null): {
  sign: 'avance' | 'dette';
  amount: string;
} {
  const num = Number(raw || '0');
  if (!Number.isFinite(num) || num === 0) {
    return { sign: 'avance', amount: '0' };
  }
  return {
    sign: num < 0 ? 'dette' : 'avance',
    amount: Math.abs(num).toFixed(2).replace(/\.00$/, ''),
  };
}

function buildSignedAmount(sign: 'avance' | 'dette', raw: string): string {
  const cleaned = raw.trim().replace(',', '.').replace(/^[+-]/, '') || '0';
  if (Number(cleaned) === 0) return '0';
  return sign === 'dette' ? `-${cleaned}` : cleaned;
}

export function TreasuryView({
  currentUser,
  myPermissions,
  authCred,
  treasury,
  onUpdated,
}: TreasuryViewProps) {
  const { t } = useI18n();
  const [caisseSign, setCaisseSign] = useState<'avance' | 'dette'>('avance');
  const [caisseAmt, setCaisseAmt] = useState('0');
  const [dateInit, setDateInit] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const canEditStartingCash =
    currentUser.role === 'super_admin' ||
    myPermissions.canManageExpenses ||
    myPermissions.canCollectPayments;

  useEffect(() => {
    if (!treasury) return;
    const split = splitSignedAmount(treasury.caisseDepart);
    setCaisseSign(split.sign);
    setCaisseAmt(split.amount);
    setDateInit(treasury.dateInitialisation || '');
    setNotes(treasury.notes || '');
  }, [treasury]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, '/api/treasury/starting-cash', {
        method: 'PUT',
        body: JSON.stringify({
          caisseDepart: buildSignedAmount(caisseSign, caisseAmt),
          dateInitialisation: dateInit,
          notes,
        }),
      });
      await onUpdated();
      setSuccessMsg(t('saveStartingCashBtn'));
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Enregistrement impossible.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (!treasury) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm font-medium text-slate-700 dark:text-slate-300">
        {t('loadingCash')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-sm font-medium"
        >
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-300 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-sm font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Carte principale : Caisse actuelle & flux automatiques */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-control overflow-hidden">
        <div className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-6 py-5 text-white">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 dark:text-slate-300">
            <Wallet className="w-4 h-4 text-blue-300" />
            <span>{t('currentCashAuto')}</span>
          </div>
          <p
            className={`text-3xl sm:text-4xl font-extrabold font-mono-tabular mt-1.5 tracking-tight ${
              Number(treasury.caisseActuelle) < 0
                ? 'text-rose-300'
                : 'text-emerald-300'
            }`}
          >
            {treasury.caisseActuelle} {t('currencyDa')}
          </p>
          <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
            {t('cashFormula')}
          </p>
        </div>

        <div className="p-4 sm:p-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/75 border border-slate-200 dark:border-slate-700">
            <p className="font-semibold text-slate-600 dark:text-slate-400">
              {t('startingCashLabel')}
            </p>
            <p className="text-sm font-extrabold font-mono-tabular text-[#0F2942] dark:text-slate-100 mt-1">
              {treasury.caisseDepart} {t('currencyDa')}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800/70">
            <p className="font-semibold text-emerald-900 dark:text-emerald-300">
              {t('cashInReceived')}
            </p>
            <p className="text-sm font-extrabold font-mono-tabular text-emerald-800 dark:text-emerald-200 mt-1">
              +{treasury.totalEncaissements} {t('currencyDa')}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70">
            <p className="font-semibold text-rose-900 dark:text-rose-300">
              {t('sourcesPaidOut')}
            </p>
            <p className="text-sm font-extrabold font-mono-tabular text-rose-800 dark:text-rose-200 mt-1">
              −{treasury.totalFacturesSourcesPayees} {t('currencyDa')}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70">
            <p className="font-semibold text-amber-900 dark:text-amber-300">
              {t('lotsReceivableAdvance')}
            </p>
            <p className="text-sm font-extrabold font-mono-tabular text-amber-950 dark:text-amber-200 mt-1">
              {treasury.totalCreancesLots} / {treasury.totalAvancesLots} {t('currencyDa')}
            </p>
          </div>
        </div>
      </div>

      {/* Réglage de la caisse de départ */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-control p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <h2 className="text-sm sm:text-base font-bold text-[#0F2942] dark:text-slate-100">
            {t('appStartingCashTitle')}
          </h2>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {t('initialCashAmount')}
            </label>
            <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
              <button
                type="button"
                disabled={!canEditStartingCash}
                onClick={() => setCaisseSign('avance')}
                className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                  caisseSign === 'avance'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {t('positivePlus')}
              </button>
              <button
                type="button"
                disabled={!canEditStartingCash}
                onClick={() => setCaisseSign('dette')}
                className={`min-h-[32px] px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                  caisseSign === 'dette'
                    ? 'bg-rose-700 text-white'
                    : 'text-slate-700 dark:text-slate-300'
                }`}
              >
                {t('deficitMinus')}
              </button>
            </div>
          </div>
          <input
            type="text"
            inputMode="decimal"
            disabled={!canEditStartingCash}
            value={caisseAmt}
            onChange={(e) => setCaisseAmt(e.target.value)}
            placeholder="45000"
            className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 text-base font-bold font-mono-tabular text-[#0F2942] dark:text-slate-100 bg-white dark:bg-slate-950/70 disabled:bg-slate-50 dark:disabled:bg-slate-800/50 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-700/15"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
              {t('initDate')}
            </label>
            <input
              type="date"
              disabled={!canEditStartingCash}
              value={dateInit}
              onChange={(e) => setDateInit(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold font-mono-tabular text-[#0F2942] dark:text-slate-100 bg-white dark:bg-slate-950/70 disabled:bg-slate-50 dark:disabled:bg-slate-800/50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1">
              {t('noteOptional')}
            </label>
            <input
              type="text"
              disabled={!canEditStartingCash}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="..."
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs text-[#0F2942] dark:text-slate-100 bg-white dark:bg-slate-950/70 disabled:bg-slate-50 dark:disabled:bg-slate-800/50"
            />
          </div>
        </div>

        {canEditStartingCash && (
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
          >
            {saving ? t('saving') : t('saveStartingCashBtn')}
          </button>
        )}
      </form>
    </div>
  );
}
