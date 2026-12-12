import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  FileImage,
  Gauge,
  Pencil,
  Plus,
  Receipt,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppUser,
  ProfilePermissions,
  SourceMeter,
  SourceReading,
} from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import {
  addMonthsIso,
  compressPhotoFile,
  formatShortFrDate,
  getNextQuarter,
  getQuarterFromDate,
  todayIsoDate,
} from '../lib/imageUtils';

interface SourceMetersViewProps {
  currentUser: AppUser;
  myPermissions: ProfilePermissions;
  authCred: AuthCredential;
}

type MeterSlotFilter = 'TOUS' | 1 | 2;
type PaidFilter = 'TOUS' | 'non_paye' | 'paye';

export function SourceMetersView({
  currentUser,
  myPermissions,
  authCred,
}: SourceMetersViewProps) {
  const { t } = useI18n();
  const [meters, setMeters] = useState<SourceMeter[]>([]);
  const [readings, setReadings] = useState<SourceReading[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [slotFilter, setSlotFilter] = useState<MeterSlotFilter>('TOUS');
  const [paidFilter, setPaidFilter] = useState<PaidFilter>('TOUS');

  // Configuration d'un des 2 compteurs sources
  const [editingMeter, setEditingMeter] = useState<SourceMeter | null>(null);
  const [meterNumeroInput, setMeterNumeroInput] = useState('');
  const [meterLibelleInput, setMeterLibelleInput] = useState('');
  const [meterIndexDepartInput, setMeterIndexDepartInput] = useState('');
  const [meterSoldeSign, setMeterSoldeSign] = useState<'dette' | 'avance'>('dette');
  const [meterSoldeAmt, setMeterSoldeAmt] = useState('0');
  const [savingMeter, setSavingMeter] = useState(false);

  // Saisie / mise à jour d'un relevé trimestriel
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingReadingId, setEditingReadingId] = useState<number | null>(null);
  const [formMeterId, setFormMeterId] = useState<number>(0);
  const [formAnnee, setFormAnnee] = useState<number>(new Date().getFullYear());
  const [formTrimestre, setFormTrimestre] = useState<1 | 2 | 3 | 4>(1);
  const [formAncienIndex, setFormAncienIndex] = useState('');
  const [formNouveauIndex, setFormNouveauIndex] = useState('');
  const [formMontantFacture, setFormMontantFacture] = useState('');
  const [formMontantRecupere, setFormMontantRecupere] = useState('0');
  const [formDateReleve, setFormDateReleve] = useState('');
  const [formProchainReleve, setFormProchainReleve] = useState('');
  const [formEstPaye, setFormEstPaye] = useState(false);
  const [formDatePaiement, setFormDatePaiement] = useState('');
  const [formPhotoFacture, setFormPhotoFacture] = useState('');
  const [formPhotoQuittance, setFormPhotoQuittance] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [savingReading, setSavingReading] = useState(false);
  const [scanningDoc, setScanningDoc] = useState<'facture' | 'quittance' | null>(
    null
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Visionneuse plein écran d'une photo (facture ou quittance)
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    title: string;
    src: string;
  } | null>(null);

  const canEditTechnical =
    currentUser.role === 'super_admin' ||
    myPermissions.canEditApartments ||
    myPermissions.canManageExpenses;
  const canEditFinance =
    currentUser.role === 'super_admin' ||
    myPermissions.canManageExpenses ||
    myPermissions.canCollectPayments;
  const canModifyAny = canEditTechnical || canEditFinance;

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{
        meters: SourceMeter[];
        readings: SourceReading[];
      }>(authCred, '/api/source-meters');
      setMeters(data.meters);
      setReadings(data.readings);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les compteurs sources.'
      );
    } finally {
      setLoading(false);
    }
  }, [authCred]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const latestByMeterId = useMemo(() => {
    const map = new Map<number, SourceReading>();
    for (const r of readings) {
      if (!map.has(r.meterId)) {
        map.set(r.meterId, r);
      }
    }
    return map;
  }, [readings]);

  const filteredReadings = useMemo(() => {
    return readings.filter((r) => {
      if (slotFilter !== 'TOUS' && r.slot !== slotFilter) return false;
      if (paidFilter === 'paye' && !r.estPaye) return false;
      if (paidFilter === 'non_paye' && r.estPaye) return false;
      return true;
    });
  }, [readings, slotFilter, paidFilter]);

  const openMeterConfig = (meter: SourceMeter) => {
    setEditingMeter(meter);
    setMeterNumeroInput(meter.numeroCompteur);
    setMeterLibelleInput(meter.libelle || `${t('sourceMeter')} ${meter.slot}`);
    setMeterIndexDepartInput(meter.indexDepart || '');
    const sDep = Number(meter.soldeDepart || '0');
    setMeterSoldeSign(sDep > 0 ? 'avance' : 'dette');
    setMeterSoldeAmt(
      sDep === 0 ? '0' : Math.abs(sDep).toFixed(2).replace(/\.00$/, '')
    );
    setError(null);
  };

  const handleSaveMeterConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMeter) return;
    setSavingMeter(true);
    setError(null);
    setSuccessMsg(null);
    const cleanedSolde =
      meterSoldeAmt.trim().replace(',', '.').replace(/^[+-]/, '') || '0';
    const signedSolde =
      Number(cleanedSolde) === 0
        ? '0'
        : meterSoldeSign === 'dette'
          ? `-${cleanedSolde}`
          : cleanedSolde;
    try {
      await apiRequest(authCred, `/api/source-meters/${editingMeter.slot}`, {
        method: 'PUT',
        body: JSON.stringify({
          numeroCompteur: meterNumeroInput,
          libelle: meterLibelleInput,
          indexDepart: meterIndexDepartInput,
          soldeDepart: signedSolde,
        }),
      });
      setEditingMeter(null);
      await loadData();
      setSuccessMsg(`Compteur Source ${editingMeter.slot} enregistré.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSavingMeter(false);
    }
  };

  // Automate intelligent : pré-remplit le prochain trimestre + l'ancien index (ou index de départ) + dates
  const openNewReading = (meter: SourceMeter) => {
    const prev = latestByMeterId.get(meter.id);
    const today = todayIsoDate();
    const period = prev
      ? getNextQuarter(prev.annee, prev.trimestre)
      : getQuarterFromDate(today);

    setEditingReadingId(null);
    setFormMeterId(meter.id);
    setFormAnnee(period.annee);
    setFormTrimestre(period.trimestre);
    setFormAncienIndex(prev ? prev.nouveauIndex : meter.indexDepart || '');
    setFormNouveauIndex('');
    setFormMontantFacture('');
    setFormMontantRecupere('0');
    setFormDateReleve(today);
    setFormProchainReleve(addMonthsIso(today, 3));
    setFormEstPaye(false);
    setFormDatePaiement('');
    setFormPhotoFacture('');
    setFormPhotoQuittance('');
    setFormNotes('');
    setConfirmDeleteId(null);
    setError(null);
    setDrawerOpen(true);
  };

  const openExistingReading = (r: SourceReading) => {
    setEditingReadingId(r.id);
    setFormMeterId(r.meterId);
    setFormAnnee(r.annee);
    setFormTrimestre(r.trimestre);
    setFormAncienIndex(r.ancienIndex);
    setFormNouveauIndex(r.nouveauIndex);
    setFormMontantFacture(r.montantFacture);
    setFormMontantRecupere(r.montantRecupere);
    setFormDateReleve(r.dateReleve || todayIsoDate());
    setFormProchainReleve(
      r.prochainReleve || addMonthsIso(r.dateReleve || todayIsoDate(), 3)
    );
    setFormEstPaye(r.estPaye);
    setFormDatePaiement(r.datePaiement);
    setFormPhotoFacture(r.photoFacture);
    setFormPhotoQuittance(r.photoQuittance);
    setFormNotes(r.notes);
    setConfirmDeleteId(null);
    setError(null);
    setDrawerOpen(true);
  };

  const handleMeterSwitchInForm = (nextMeterId: number) => {
    setFormMeterId(nextMeterId);
    if (!editingReadingId) {
      const prev = latestByMeterId.get(nextMeterId);
      const selectedM = meters.find((m) => m.id === nextMeterId);
      if (prev) {
        const nextPeriod = getNextQuarter(prev.annee, prev.trimestre);
        setFormAnnee(nextPeriod.annee);
        setFormTrimestre(nextPeriod.trimestre);
        setFormAncienIndex(prev.nouveauIndex);
      } else {
        setFormAncienIndex(selectedM?.indexDepart || '');
      }
    }
  };

  const handlePhotoSelect = async (
    file: File | undefined,
    kind: 'facture' | 'quittance'
  ) => {
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressPhotoFile(file, 1280, 0.72);
      if (kind === 'facture') {
        setFormPhotoFacture(compressed);
      } else {
        setFormPhotoQuittance(compressed);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Impossible de charger la photo.'
      );
    }
  };

  const handleSmartScan = async (kind: 'facture' | 'quittance') => {
    const img = kind === 'facture' ? formPhotoFacture : formPhotoQuittance;
    if (!img) return;
    setScanningDoc(kind);
    setError(null);
    try {
      const res = await apiRequest<{
        extracted: {
          numeroCompteur: string;
          ancienIndex: string;
          nouveauIndex: string;
          montantFacture: string;
          dateReleve: string;
          prochainReleve: string;
          annee: number | null;
          trimestre: number | null;
          estPaye: boolean;
          datePaiement: string;
        };
      }>(authCred, '/api/source-readings/analyze-photo', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: img, docType: kind }),
      });

      const ext = res.extracted;
      if (kind === 'facture') {
        if (ext.ancienIndex && !formAncienIndex) setFormAncienIndex(ext.ancienIndex);
        if (ext.nouveauIndex) setFormNouveauIndex(ext.nouveauIndex);
        if (ext.montantFacture) setFormMontantFacture(ext.montantFacture);
        if (ext.dateReleve) {
          setFormDateReleve(ext.dateReleve);
          setFormProchainReleve(ext.prochainReleve || addMonthsIso(ext.dateReleve, 3));
        } else if (ext.prochainReleve) {
          setFormProchainReleve(ext.prochainReleve);
        }
        if (ext.annee) setFormAnnee(ext.annee);
        if (ext.trimestre && ext.trimestre >= 1 && ext.trimestre <= 4) {
          setFormTrimestre(ext.trimestre as 1 | 2 | 3 | 4);
        }
        if (ext.numeroCompteur) {
          const matchedMeter = meters.find(
            (m) =>
              m.numeroCompteur &&
              m.numeroCompteur.replace(/\s+/g, '') ===
                ext.numeroCompteur.replace(/\s+/g, '').toUpperCase()
          );
          if (matchedMeter) setFormMeterId(matchedMeter.id);
        }
        setSuccessMsg('Facture analysée : vérifiez les champs pré-remplis.');
      } else {
        setFormEstPaye(true);
        setFormDatePaiement(ext.datePaiement || todayIsoDate());
        setSuccessMsg('Quittance analysée et paiement marqué comme payé.');
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Lecture automatique impossible sur cette photo.'
      );
    } finally {
      setScanningDoc(null);
    }
  };

  const handleSaveReading = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, '/api/source-readings', {
        method: 'POST',
        body: JSON.stringify({
          id: editingReadingId ?? undefined,
          meterId: formMeterId,
          annee: formAnnee,
          trimestre: formTrimestre,
          ancienIndex: formAncienIndex || '0',
          nouveauIndex: formNouveauIndex || '0',
          montantFacture: formMontantFacture || '0',
          montantRecupere: formMontantRecupere || '0',
          dateReleve: formDateReleve,
          prochainReleve: formProchainReleve,
          estPaye: formEstPaye,
          datePaiement: formEstPaye ? formDatePaiement || todayIsoDate() : '',
          photoFacture: formPhotoFacture,
          photoQuittance: formPhotoQuittance,
          notes: formNotes,
        }),
      });
      setDrawerOpen(false);
      await loadData();
      setSuccessMsg('Relevé trimestriel enregistré.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSavingReading(false);
    }
  };

  const handleDeleteReading = async (id: number) => {
    setSavingReading(true);
    setError(null);
    try {
      await apiRequest(authCred, `/api/source-readings/${id}`, {
        method: 'DELETE',
      });
      setDrawerOpen(false);
      setConfirmDeleteId(null);
      await loadData();
      setSuccessMsg('Relevé supprimé.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setSavingReading(false);
    }
  };

  const computedConso = useMemo(() => {
    const a = Number(formAncienIndex.replace(',', '.'));
    const n = Number(formNouveauIndex.replace(',', '.'));
    if (!Number.isFinite(a) || !Number.isFinite(n) || n < a) return null;
    return (n - a).toFixed(2);
  }, [formAncienIndex, formNouveauIndex]);

  const computedReste = useMemo(() => {
    const f = Number(formMontantFacture.replace(',', '.')) || 0;
    const r = Number(formMontantRecupere.replace(',', '.')) || 0;
    return (f - r).toFixed(2);
  }, [formMontantFacture, formMontantRecupere]);

  if (loading) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200/80 p-8 text-center text-sm text-slate-500">
        {t('loadingSources')}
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
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm">
          {successMsg}
        </div>
      )}

      {/* Les 2 Compteurs Sources — Cartes claires orientées téléphone */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {meters.map((meter) => {
          const latest = latestByMeterId.get(meter.id);
          const factureNum = latest ? Number(latest.montantFacture) : 0;
          const recupNum = latest ? Number(latest.montantRecupere) : 0;
          const pct =
            factureNum > 0
              ? Math.min(100, Math.round((recupNum / factureNum) * 100))
              : 0;

          return (
            <div
              key={meter.id}
              className="bg-white rounded-2xl border border-slate-200/80 shadow-control p-4 flex flex-col justify-between gap-3.5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500">
                      {meter.libelle || `${t('sourceMeter')} ${meter.slot}`}
                    </p>
                    <h2 className="text-lg font-bold text-[#16324F] font-mono-tabular mt-0.5 truncate">
                      {meter.numeroCompteur
                        ? `N° ${meter.numeroCompteur}`
                        : t('numberMissing')}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500 mt-1 font-mono-tabular">
                      <span>
                        {t('startIndexLabel')}{' '}
                        <strong className="text-slate-700">
                          {meter.indexDepart ? `${meter.indexDepart} kWh` : t('toFill')}
                        </strong>
                      </span>
                      <span>
                        {t('startBalanceLabel')}{' '}
                        <strong
                          className={
                            Number(meter.soldeDepart) < 0
                              ? 'text-rose-700'
                              : 'text-slate-700'
                          }
                        >
                          {meter.soldeDepart} {t('currencyDa')}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {canEditTechnical && (
                    <button
                      type="button"
                      onClick={() => openMeterConfig(meter)}
                      aria-label={`${t('configure')} ${t('meterShort')} ${meter.slot}`}
                      className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{meter.numeroCompteur ? t('settings') : t('configure')}</span>
                    </button>
                  )}
                </div>

                {latest ? (
                  <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800">
                        {t('latestShort')} {t('quarterPrefix')}{latest.trimestre} {latest.annee} ·{' '}
                        <span className="font-mono-tabular">
                          {latest.consommationKwh} kWh
                        </span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          latest.estPaye ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {latest.estPaye ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {latest.estPaye ? t('paid') : t('unpaid')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>
                          {t('recovered')}{' '}
                          <strong className="font-mono-tabular text-[#16324F]">
                            {latest.montantRecupere} {t('currencyDa')}
                          </strong>
                        </span>
                        <span className="font-mono-tabular">
                          {t('billLabel')} {latest.montantFacture} {t('currencyDa')}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            pct >= 100 ? 'bg-emerald-600' : 'bg-[#16324F]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        {t('indexWord')}{' '}
                        <span className="font-mono-tabular">
                          {latest.ancienIndex} → {latest.nouveauIndex}
                        </span>
                      </span>
                      {latest.prochainReleve && (
                        <span>
                          {t('nextReading')}{' '}
                          <strong className="font-mono-tabular text-slate-700">
                            {formatShortFrDate(latest.prochainReleve)}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <p className="mt-3 pt-3 border-t border-slate-100 text-xs text-slate-500">
                    {t('noQuarterSaved')}
                  </p>
                )}
              </div>

              {canModifyAny && (
                <div className="flex gap-2">
                  {!meter.numeroCompteur ? (
                    <button
                      type="button"
                      onClick={() => openMeterConfig(meter)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-[#16324F] text-white text-xs font-semibold hover:bg-[#1E4266] transition-colors cursor-pointer"
                    >
                      {t('enterMeterNumBtn')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openNewReading(meter)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-[#16324F] text-white text-xs font-semibold hover:bg-[#1E4266] transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t('newQuarterPrefill')}</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Filtres rapides trimestres */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-control p-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
        <div className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 rounded-xl gap-0.5 w-full sm:w-auto">
          {(
            [
              { key: 'TOUS', label: t('bothMeters') },
              { key: 1, label: t('meter1') },
              { key: 2, label: t('meter2') },
            ] as const
          ).map((item) => (
            <button
              key={String(item.key)}
              type="button"
              onClick={() => setSlotFilter(item.key)}
              className={`min-h-[36px] min-w-0 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold transition-all truncate cursor-pointer ${
                slotFilter === item.key
                  ? 'bg-[#16324F] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 rounded-xl gap-0.5 w-full sm:w-auto">
          {(
            [
              { key: 'TOUS', label: t('allReadings') },
              { key: 'non_paye', label: t('unpaidReadings') },
              { key: 'paye', label: t('paidReadings') },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setPaidFilter(item.key)}
              className={`min-h-[36px] min-w-0 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-semibold transition-all truncate cursor-pointer ${
                paidFilter === item.key
                  ? 'bg-white text-[#16324F] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Liste / Historique des trimestres */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-control overflow-hidden">
        {filteredReadings.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Gauge className="w-8 h-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              {t('noReadingYet')}
            </p>
            <p className="text-xs text-slate-500">
              {t('noReadingHint')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredReadings.map((r) => {
              const resteNum = Number(r.resteARecuperer);
              return (
                <div
                  key={r.id}
                  onClick={() => openExistingReading(r)}
                  className="p-4 hover:bg-slate-50/80 active:bg-slate-100 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-bold text-[#16324F] font-mono-tabular">
                        {t('quarterPrefix')}{r.trimestre} {r.annee}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="font-semibold text-slate-800">
                        {r.libelle}
                      </span>
                      {r.numeroCompteur && (
                        <span className="text-xs font-mono-tabular text-slate-500">
                          ({r.numeroCompteur})
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        {t('indexWord')}{' '}
                        <span className="font-mono-tabular font-medium text-slate-800">
                          {r.ancienIndex} → {r.nouveauIndex}
                        </span>{' '}
                        ({r.consommationKwh} kWh)
                      </span>
                      {r.dateReleve && (
                        <span>{t('readingWord')} {formatShortFrDate(r.dateReleve)}</span>
                      )}
                      {r.prochainReleve && (
                        <span>
                          {t('nextWord')} {formatShortFrDate(r.prochainReleve)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] pt-0.5">
                      {r.photoFacture && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxPhoto({
                              title: `${t('billWord')} ${t('quarterPrefix')}${r.trimestre} ${r.annee} — ${r.libelle}`,
                              src: r.photoFacture,
                            });
                          }}
                          className="inline-flex items-center gap-1 text-[#16324F] font-semibold hover:underline cursor-pointer"
                        >
                          <FileImage className="w-3.5 h-3.5" />
                          <span>{t('viewBill')}</span>
                        </button>
                      )}
                      {r.photoQuittance && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setLightboxPhoto({
                              title: `${t('receiptWord')} ${t('quarterPrefix')}${r.trimestre} ${r.annee} — ${r.libelle}`,
                              src: r.photoQuittance,
                            });
                          }}
                          className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>{t('viewReceipt')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    <div className="text-end">
                      <div className="text-sm font-bold text-[#16324F] font-mono-tabular">
                        {r.montantFacture} {t('currencyDa')}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-slate-500">
                        {t('recovered')} {r.montantRecupere} {t('currencyDa')}
                        {resteNum > 0 ? ` (${t('restShort')} ${r.resteARecuperer})` : ''}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        r.estPaye ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {r.estPaye ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      {r.estPaye ? t('paid') : t('unpaid')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Modal de configuration rapide du numéro de compteur source */}
      {editingMeter && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 backdrop-blur-xs overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`${t('configure')} ${t('sourceMeter')} ${editingMeter.slot}`}
        >
          <form
            onSubmit={handleSaveMeterConfig}
            className="w-full max-w-full sm:max-w-md max-h-[90dvh] bg-white rounded-t-3xl sm:rounded-2xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
          >
            <div className="shrink-0 bg-[#16324F] px-4 sm:px-5 pt-2.5 pb-3.5 sm:py-3.5 text-white">
              <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2.5" />
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">
                  {t('sourceMeter')} {editingMeter.slot}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingMeter(null)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-white/80 hover:text-white cursor-pointer"
                  aria-label={t('close')}
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('sonelgazMeterNum')}
                </label>
                <input
                  type="text"
                  required
                  value={meterNumeroInput}
                  onChange={(e) => setMeterNumeroInput(e.target.value)}
                  placeholder="10948271"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-base font-bold font-mono-tabular focus:outline-none focus:border-[#16324F]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('startIndexT1Hint')}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={meterIndexDepartInput}
                  onChange={(e) => setMeterIndexDepartInput(e.target.value)}
                  placeholder="12400"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-bold font-mono-tabular focus:outline-none focus:border-[#16324F]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    {t('startSonelgazBal')}
                  </label>
                  <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setMeterSoldeSign('dette')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                        meterSoldeSign === 'dette'
                          ? 'bg-rose-700 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      {t('debtMinus')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeterSoldeSign('avance')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                        meterSoldeSign === 'avance'
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-600'
                      }`}
                    >
                      {t('advancePlus')}
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={meterSoldeAmt}
                  onChange={(e) => setMeterSoldeAmt(e.target.value)}
                  placeholder="0"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono-tabular focus:outline-none focus:border-[#16324F]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {t('labelOpt')}
                </label>
                <input
                  type="text"
                  value={meterLibelleInput}
                  onChange={(e) => setMeterLibelleInput(e.target.value)}
                  placeholder={`${t('sourceMeter')} ${editingMeter.slot}`}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-[#16324F]"
                />
              </div>
            </div>

            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setEditingMeter(null)}
                className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={savingMeter}
                className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-[#16324F] text-white text-sm font-semibold hover:bg-[#1E4266] disabled:opacity-50 cursor-pointer"
              >
                {savingMeter ? t('saving') : t('save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom Sheet / Drawer : Relevé trimestriel complet */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-slate-900/50 backdrop-blur-xs overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('quarterFollowupSub')}
        >
          <form
            onSubmit={handleSaveReading}
            className="w-full max-w-full sm:max-w-lg bg-white h-[90dvh] sm:h-full rounded-t-3xl sm:rounded-none flex flex-col overflow-hidden shadow-elevated-drawer animate-drawer-enter"
          >
            <div className="bg-[#16324F] px-4 sm:px-5 pt-2.5 pb-4 sm:py-4 text-white shrink-0">
              <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2.5" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-sky-200/90">
                    {t('quarterFollowupSub')}
                  </p>
                  <h3 className="text-lg font-bold">
                    {editingReadingId
                      ? `${t('readingTitle')} ${t('quarterPrefix')}${formTrimestre} ${formAnnee}`
                      : `${t('newReadingTitle')} ${t('quarterPrefix')}${formTrimestre} ${formAnnee}`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label={t('close')}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-white/80 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-5 bg-[#F4F6F9]">
              {/* Compteur + Trimestre */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {meters.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!canModifyAny || Boolean(editingReadingId)}
                      onClick={() => handleMeterSwitchInForm(m.id)}
                      className={`min-h-[44px] px-3 rounded-xl text-start transition-all border cursor-pointer disabled:opacity-80 ${
                        formMeterId === m.id
                          ? 'bg-[#16324F] text-white border-[#16324F]'
                          : 'bg-slate-50 text-slate-800 border-slate-200'
                      }`}
                    >
                      <div className="text-xs font-bold">
                        {t('meterShort')} {m.slot}
                      </div>
                      <div
                        className={`text-[11px] font-mono-tabular truncate ${
                          formMeterId === m.id ? 'text-sky-200' : 'text-slate-500'
                        }`}
                      >
                        {m.numeroCompteur || t('noNumberDefined')}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-5 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {t('yearLabel')}
                    </label>
                    <input
                      type="number"
                      min={2020}
                      max={2100}
                      disabled={!canEditTechnical}
                      value={formAnnee}
                      onChange={(e) => setFormAnnee(Number(e.target.value))}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-bold font-mono-tabular bg-white"
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {t('quarterLabel')}
                    </label>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-xl">
                      {([1, 2, 3, 4] as const).map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={!canEditTechnical}
                          onClick={() => setFormTrimestre(q)}
                          className={`min-h-[34px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            formTrimestre === q
                              ? 'bg-[#16324F] text-white shadow-sm'
                              : 'text-slate-600'
                          }`}
                        >
                          {t('quarterPrefix')}{q}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Photo de la facture + Lecture automatique IA */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16324F]">
                    {t('billPhotoTitle')}
                  </span>
                  {formPhotoFacture && canModifyAny && (
                    <button
                      type="button"
                      disabled={scanningDoc !== null}
                      onClick={() => handleSmartScan('facture')}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-sky-50 border border-sky-200 text-[#16324F] text-xs font-semibold hover:bg-sky-100 disabled:opacity-50 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        {scanningDoc === 'facture'
                          ? t('readingPhoto')
                          : t('prefillFromPhoto')}
                      </span>
                    </button>
                  )}
                </div>

                {formPhotoFacture ? (
                  <div className="space-y-2">
                    <img
                      src={formPhotoFacture}
                      alt={t('billPhotoTitle')}
                      onClick={() =>
                        setLightboxPhoto({
                          title: `${t('billWord')} ${t('quarterPrefix')}${formTrimestre} ${formAnnee}`,
                          src: formPhotoFacture,
                        })
                      }
                      className="w-full max-h-48 object-cover rounded-xl border border-slate-200 cursor-pointer"
                    />
                    {canModifyAny && (
                      <div className="flex items-center justify-between text-xs">
                        <label className="text-[#16324F] font-semibold cursor-pointer hover:underline">
                          {t('replacePhoto')}
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) =>
                              handlePhotoSelect(e.target.files?.[0], 'facture')
                            }
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setFormPhotoFacture('')}
                          className="text-rose-700 font-medium cursor-pointer"
                        >
                          {t('removePhoto')}
                        </button>
                      </div>
                    )}
                  </div>
                ) : canModifyAny ? (
                  <label className="flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs font-semibold text-[#16324F] hover:bg-slate-100 cursor-pointer">
                    <Camera className="w-4 h-4" />
                    <span>{t('takeOrPickBill')}</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) =>
                        handlePhotoSelect(e.target.files?.[0], 'facture')
                      }
                    />
                  </label>
                ) : (
                  <p className="text-xs text-slate-400">{t('noPhotoAttached')}</p>
                )}
              </div>

              {/* Index & Consommation + Montant & Dates */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#16324F]">
                    {t('indexAndBilling')}
                  </span>
                  {computedConso !== null && (
                    <span className="text-xs font-bold text-emerald-700 font-mono-tabular">
                      {t('consoLabel')} {computedConso} kWh
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="text-[11px] font-semibold text-slate-600">
                        {t('oldIndex')}
                      </label>
                      {!editingReadingId && formAncienIndex && (
                        <span
                          title={t('autoPrevHint')}
                          className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-[10px] font-semibold text-[#16324F]"
                        >
                          {t('autoRolledLabel')}
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      disabled={!canEditTechnical}
                      value={formAncienIndex}
                      onChange={(e) => setFormAncienIndex(e.target.value)}
                      placeholder="12400"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-bold font-mono-tabular bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {t('newIndex')}
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      disabled={!canEditTechnical}
                      value={formNouveauIndex}
                      onChange={(e) => setFormNouveauIndex(e.target.value)}
                      placeholder="15820"
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-bold font-mono-tabular bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {t('billAmountDa')}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    disabled={!canModifyAny}
                    value={formMontantFacture}
                    onChange={(e) => setFormMontantFacture(e.target.value)}
                    placeholder="24500.00"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-base font-bold font-mono-tabular bg-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                      <Calendar className="w-3 h-3" />
                      <span>{t('readingDate')}</span>
                    </label>
                    <input
                      type="date"
                      disabled={!canEditTechnical}
                      value={formDateReleve}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormDateReleve(val);
                        if (val) setFormProchainReleve(addMonthsIso(val, 3));
                      }}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 text-xs font-mono-tabular bg-white"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                      <Calendar className="w-3 h-3" />
                      <span>{t('nextReading3m')}</span>
                    </label>
                    <input
                      type="date"
                      disabled={!canEditTechnical}
                      value={formProchainReleve}
                      onChange={(e) => setFormProchainReleve(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 text-xs font-mono-tabular bg-white"
                    />
                  </div>
                </div>
              </div>

              {/* Suivi financier : Montant récupéré + Payé ou pas + Photo quittance */}
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16324F]">
                    {t('recoveryAndPayment')}
                  </span>
                  {Number(computedReste) > 0 ? (
                    <span className="text-xs font-semibold text-amber-700 font-mono-tabular">
                      {t('restDa')} {computedReste} {t('currencyDa')}
                    </span>
                  ) : (
                    Number(formMontantFacture) > 0 && (
                      <span className="text-xs font-semibold text-emerald-700">
                        {t('covered100')}
                      </span>
                    )
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-600">
                      {t('recoveredAmountDa')}
                    </label>
                    {canEditFinance && Number(formMontantFacture) > 0 && (
                      <button
                        type="button"
                        onClick={() => setFormMontantRecupere(formMontantFacture)}
                        className="text-[11px] font-semibold text-[#16324F] hover:underline cursor-pointer"
                      >
                        {t('allRecovered')} ({formMontantFacture})
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={!canEditFinance}
                    value={formMontantRecupere}
                    onChange={(e) => setFormMontantRecupere(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-bold font-mono-tabular bg-white disabled:bg-slate-50"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {t('billPaidQuestion')}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      disabled={!canEditFinance}
                      onClick={() => setFormEstPaye(false)}
                      className={`min-h-[40px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        !formEstPaye
                          ? 'bg-rose-700 text-white shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {t('unpaid')}
                    </button>
                    <button
                      type="button"
                      disabled={!canEditFinance}
                      onClick={() => {
                        setFormEstPaye(true);
                        if (!formDatePaiement) setFormDatePaiement(todayIsoDate());
                      }}
                      className={`min-h-[40px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        formEstPaye
                          ? 'bg-emerald-700 text-white shadow-sm'
                          : 'text-slate-600'
                      }`}
                    >
                      {t('paid')}
                    </button>
                  </div>
                </div>

                {formEstPaye && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      {t('paymentDate')}
                    </label>
                    <input
                      type="date"
                      disabled={!canEditFinance}
                      value={formDatePaiement}
                      onChange={(e) => setFormDatePaiement(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono-tabular bg-white"
                    />
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      {t('receiptPhotoTitle')}
                    </span>
                    {formPhotoQuittance && canEditFinance && (
                      <button
                        type="button"
                        disabled={scanningDoc !== null}
                        onClick={() => handleSmartScan('quittance')}
                        className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>
                          {scanningDoc === 'quittance'
                            ? t('readingPhoto')
                            : t('readDate')}
                        </span>
                      </button>
                    )}
                  </div>

                  {formPhotoQuittance ? (
                    <div className="space-y-2">
                      <img
                        src={formPhotoQuittance}
                        alt={t('receiptPhotoTitle')}
                        onClick={() =>
                          setLightboxPhoto({
                            title: `${t('receiptWord')} ${t('quarterPrefix')}${formTrimestre} ${formAnnee}`,
                            src: formPhotoQuittance,
                          })
                        }
                        className="w-full max-h-44 object-cover rounded-xl border border-slate-200 cursor-pointer"
                      />
                      {canEditFinance && (
                        <div className="flex items-center justify-between text-xs">
                          <label className="text-[#16324F] font-semibold cursor-pointer hover:underline">
                            {t('replacePhoto')}
                            <input
                              type="file"
                              accept="image/*"
                              capture="environment"
                              className="hidden"
                              onChange={(e) =>
                                handlePhotoSelect(
                                  e.target.files?.[0],
                                  'quittance'
                                )
                              }
                            />
                          </label>
                          <button
                            type="button"
                            onClick={() => setFormPhotoQuittance('')}
                            className="text-rose-700 font-medium cursor-pointer"
                          >
                            {t('removePhoto')}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : canEditFinance ? (
                    <label className="flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs font-semibold text-[#16324F] hover:bg-slate-100 cursor-pointer">
                      <Receipt className="w-4 h-4" />
                      <span>{t('takeOrPickReceipt')}</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        onChange={(e) =>
                          handlePhotoSelect(e.target.files?.[0], 'quittance')
                        }
                      />
                    </label>
                  ) : (
                    <p className="text-xs text-slate-400">{t('noReceiptAttached')}</p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {t('noteOptional')}
                  </label>
                  <input
                    type="text"
                    disabled={!canModifyAny}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder={t('noteAgencyPlaceholder')}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs bg-white"
                  />
                </div>
              </div>

              {currentUser.role === 'super_admin' && editingReadingId && (
                <div className="pt-1">
                  {confirmDeleteId !== editingReadingId ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(editingReadingId)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('deleteReadingBtn')}</span>
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                      <span className="text-xs text-rose-900">
                        {t('confirmDeleteQuestion')}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs cursor-pointer"
                        >
                          {t('no')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReading(editingReadingId)}
                          className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          {t('delete')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Pied fixe toujours accessible au pouce */}
            <div className="shrink-0 px-5 py-3.5 bg-white border-t border-slate-200 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white text-slate-700 text-sm font-medium cursor-pointer"
              >
                {canModifyAny ? t('cancel') : t('close')}
              </button>
              {canModifyAny && (
                <button
                  type="submit"
                  disabled={savingReading}
                  className="flex-1 min-h-[44px] px-5 rounded-xl bg-[#16324F] text-white text-sm font-semibold hover:bg-[#1E4266] disabled:opacity-50 cursor-pointer"
                >
                  {savingReading ? t('saving') : t('save')}
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Visionneuse plein écran des factures / quittances */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-[60] bg-slate-950/90 flex flex-col p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="flex items-center justify-between text-white pb-3">
            <span className="text-sm font-semibold truncate">
              {lightboxPhoto.title}
            </span>
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 text-white cursor-pointer"
              aria-label={t('closePhotoAria')}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-hidden">
            <img
              src={lightboxPhoto.src}
              alt={lightboxPhoto.title}
              className="max-w-full max-h-full object-contain rounded-xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
