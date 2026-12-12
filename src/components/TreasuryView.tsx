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
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center text-sm text-slate-500">
        {t('loadingCash')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-sm"
        >
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Carte principale : Caisse actuelle & flux automatiques */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-control p-4 sm:p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Wallet className="w-4 h-4 text-[#16324F]" />
              <span>{t('currentCashAuto')}</span>
            </div>
            <p
              className={`text-2xl sm:text-3xl font-bold font-mono-tabular mt-1 ${
                Number(treasury.caisseActuelle) < 0
                  ? 'text-rose-700'
                  : 'text-emerald-700'
              }`}
            >
              {treasury.caisseActuelle} DA
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              {t('cashFormula')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-slate-100 text-xs">
          <div className="p-3 rounded-xl bg-slate-50">
            <p className="text-slate-500">{t('startingCashLabel')}</p>
            <p className="font-bold font-mono-tabular text-[#16324F] mt-0.5">
              {treasury.caisseDepart} DA
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50">
            <p className="text-slate-500">{t('cashInReceived')}</p>
            <p className="font-bold font-mono-tabular text-emerald-700 mt-0.5">
              +{treasury.totalEncaissements} DA
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50">
            <p className="text-slate-500">{t('sourcesPaidOut')}</p>
            <p className="font-bold font-mono-tabular text-rose-700 mt-0.5">
              −{treasury.totalFacturesSourcesPayees} DA
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50">
            <p className="text-slate-500">{t('lotsReceivableAdvance')}</p>
            <p className="font-bold font-mono-tabular text-amber-700 mt-0.5">
              {treasury.totalCreancesLots} / {treasury.totalAvancesLots} DA
            </p>
          </div>
        </div>
      </div>

      {/* Réglage de la caisse de départ */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-slate-200/80 shadow-control p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4 text-[#16324F]" />
          <h2 className="text-sm sm:text-base font-bold text-[#16324F]">
            {t('appStartingCashTitle')}
          </h2>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-semibold text-slate-700">
              {t('initialCashAmount')}
            </label>
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                disabled={!canEditStartingCash}
                onClick={() => setCaisseSign('avance')}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                  caisseSign === 'avance'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600'
                }`}
              >
                {t('positivePlus')}
              </button>
              <button
                type="button"
                disabled={!canEditStartingCash}
                onClick={() => setCaisseSign('dette')}
                className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                  caisseSign === 'dette'
                    ? 'bg-rose-700 text-white'
                    : 'text-slate-600'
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
            className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base font-bold font-mono-tabular bg-white disabled:bg-slate-50 focus:outline-none focus:border-[#16324F]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('initDate')}
            </label>
            <input
              type="date"
              disabled={!canEditStartingCash}
              value={dateInit}
              onChange={(e) => setDateInit(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono-tabular bg-white disabled:bg-slate-50"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {t('noteOptional')}
            </label>
            <input
              type="text"
              disabled={!canEditStartingCash}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="..."
              className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs bg-white disabled:bg-slate-50"
            />
          </div>
        </div>

        {canEditStartingCash && (
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto min-h-[44px] px-5 rounded-xl bg-[#16324F] text-white text-sm font-semibold hover:bg-[#1E4266] disabled:opacity-50 cursor-pointer"
          >
            {saving ? t('saving') : t('saveStartingCashBtn')}
          </button>
        )}
      </form>
    </div>
  );
}
