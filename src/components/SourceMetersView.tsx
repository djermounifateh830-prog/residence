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
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm font-medium text-slate-700 dark:text-slate-300">
        {t('loadingSources')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/45 border border-rose-300 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-sm font-medium"
        >
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-300 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200 text-sm font-medium">
          {successMsg}
        </div>
      )}

      {/* Les 2 Compteurs Sources — Cartes haute lisibilité téléphone */}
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
              className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-control overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 py-3.5 text-white flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-200">
                      {meter.libelle || `${t('sourceMeter')} ${meter.slot}`}
                    </p>
                    <h2 className="text-lg font-extrabold font-mono-tabular mt-0.5 truncate">
                      {meter.numeroCompteur ? (
                        `N° ${meter.numeroCompteur}`
                      ) : (
                        <span className="text-amber-300">{t('numberMissing')}</span>
                      )}
                    </h2>
                  </div>

                  {canEditTechnical && (
                    <button
                      type="button"
                      onClick={() => openMeterConfig(meter)}
                      aria-label={`${t('configure')} ${t('meterShort')} ${meter.slot}`}
                      className="min-h-[40px] px-3 rounded-xl border border-white/25 bg-white/10 text-xs font-semibold text-white hover:bg-white/20 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{meter.numeroCompteur ? t('settings') : t('configure')}</span>
                    </button>
                  )}
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-700 dark:text-slate-300 font-mono-tabular">
                    <span>
                      {t('startIndexLabel')}{' '}
                      <strong className={meter.indexDepart ? 'text-[#0F2942] dark:text-slate-100' : 'text-amber-800 dark:text-amber-400'}>
                        {meter.indexDepart ? `${meter.indexDepart} kWh` : t('toFill')}
                      </strong>
                    </span>
                    <span>
                      {t('startBalanceLabel')}{' '}
                      <strong
                        className={
                          Number(meter.soldeDepart) < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : Number(meter.soldeDepart) > 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#0F2942] dark:text-slate-100'
                        }
                      >
                        {meter.soldeDepart} {t('currencyDa')}
                      </strong>
                    </span>
                  </div>

                  {latest ? (
                    <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-[#0F2942] dark:text-slate-100">
                          {t('latestShort')} {t('quarterPrefix')}{latest.trimestre} {latest.annee} ·{' '}
                          <span className="font-mono-tabular text-blue-700 dark:text-blue-400">
                            {latest.consommationKwh} kWh
                          </span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            latest.estPaye ? 'text-emerald-800 dark:text-emerald-400' : 'text-rose-800 dark:text-rose-400'
                          }`}
                        >
                          {latest.estPaye ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                          ) : (
                            <Clock className="w-4 h-4 text-rose-700 dark:text-rose-400" />
                          )}
                          {latest.estPaye ? t('paid') : t('unpaid')}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                          <span>
                            {t('recovered')}{' '}
                            <strong className="font-mono-tabular text-[#0F2942] dark:text-slate-100">
                              {latest.montantRecupere} {t('currencyDa')}
                            </strong>
                          </span>
                          <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                            {t('billLabel')} {latest.montantFacture} {t('currencyDa')}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${
                                pct >= 100 ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-blue-700 dark:bg-blue-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="text-xs font-extrabold font-mono-tabular text-[#0F2942] dark:text-slate-100 shrink-0">
                            {pct}%
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300">
                        <span>
                          {t('indexWord')}{' '}
                          <span className="font-mono-tabular font-semibold text-[#0F2942] dark:text-slate-100">
                            {latest.ancienIndex} → {latest.nouveauIndex}
                          </span>
                        </span>
                        {latest.prochainReleve && (
                          <span>
                            {t('nextReading')}{' '}
                            <strong className="font-mono-tabular text-[#0F2942] dark:text-slate-100">
                              {formatShortFrDate(latest.prochainReleve)}
                            </strong>
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p className="pt-3 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 font-medium">
                      {t('noQuarterSaved')}
                    </p>
                  )}
                </div>
              </div>

              {canModifyAny && (
                <div className="px-4 pb-4">
                  {!meter.numeroCompteur ? (
                    <button
                      type="button"
                      onClick={() => openMeterConfig(meter)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors cursor-pointer"
                    >
                      {t('enterMeterNumBtn')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => openNewReading(meter)}
                      className="w-full min-h-[44px] px-4 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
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
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-control p-3 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2">
        <div className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl gap-1 w-full sm:w-auto">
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
              className={`min-h-[40px] min-w-0 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold transition-all truncate cursor-pointer ${
                slotFilter === item.key
                  ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:text-[#0F2942] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl gap-1 w-full sm:w-auto">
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
              className={`min-h-[40px] min-w-0 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold transition-all truncate cursor-pointer ${
                paidFilter === item.key
                  ? 'bg-[#0F2942] dark:bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 dark:text-slate-300 hover:text-[#0F2942] dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Liste / Historique des trimestres */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-control overflow-hidden">
        {filteredReadings.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <Gauge className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-sm font-semibold text-[#0F2942] dark:text-slate-100">
              {t('noReadingYet')}
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {t('noReadingHint')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {filteredReadings.map((r) => {
              const resteNum = Number(r.resteARecuperer);
              return (
                <div
                  key={r.id}
                  onClick={() => openExistingReading(r)}
                  className={`p-4 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                    !r.estPaye
                      ? 'bg-rose-50/40 dark:bg-rose-950/25 hover:bg-rose-50/80 dark:hover:bg-rose-950/40 active:bg-rose-100/60 dark:active:bg-rose-950/50'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 active:bg-slate-100 dark:active:bg-slate-800'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-extrabold text-[#0F2942] dark:text-slate-100 font-mono-tabular">
                        {t('quarterPrefix')}{r.trimestre} {r.annee}
                      </span>
                      <span className="text-slate-400 dark:text-slate-500">·</span>
                      <span className="font-bold text-slate-800 dark:text-slate-200">
                        {r.libelle}
                      </span>
                      {r.numeroCompteur && (
                        <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
                          ({r.numeroCompteur})
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span>
                        {t('indexWord')}{' '}
                        <span className="font-mono-tabular font-semibold text-[#0F2942] dark:text-slate-100">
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

                    <div className="flex flex-wrap items-center gap-3 text-xs pt-0.5">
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
                          className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-bold hover:underline cursor-pointer"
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
                          className="inline-flex items-center gap-1 text-emerald-800 dark:text-emerald-400 font-bold hover:underline cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>{t('viewReceipt')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200/70 dark:border-slate-800">
                    <div className="text-end">
                      <div className="text-base font-extrabold text-[#0F2942] dark:text-slate-100 font-mono-tabular">
                        {r.montantFacture} {t('currencyDa')}
                      </div>
                      <div className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                        {t('recovered')} {r.montantRecupere} {t('currencyDa')}
                        {resteNum > 0 ? (
                          <span className="text-amber-800 dark:text-amber-400 font-semibold">
                            {' '}({t('restShort')} {r.resteARecuperer})
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-bold ${
                        r.estPaye ? 'text-emerald-800 dark:text-emerald-400' : 'text-rose-800 dark:text-rose-400'
                      }`}
                    >
                      {r.estPaye ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400" />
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`${t('configure')} ${t('sourceMeter')} ${editingMeter.slot}`}
        >
          <form
            onSubmit={handleSaveMeterConfig}
            className="w-full max-w-full sm:max-w-md max-h-[90dvh] bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
          >
            <div className="shrink-0 bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 pt-2.5 pb-3.5 sm:py-3.5 text-white">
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

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-4 bg-white dark:bg-slate-900">
              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {t('sonelgazMeterNum')}
                </label>
                <input
                  type="text"
                  required
                  value={meterNumeroInput}
                  onChange={(e) => setMeterNumeroInput(e.target.value)}
                  placeholder="10948271"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-base font-bold font-mono-tabular text-[#0F2942] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {t('startIndexT1Hint')}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={meterIndexDepartInput}
                  onChange={(e) => setMeterIndexDepartInput(e.target.value)}
                  placeholder="12400"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-sm font-bold font-mono-tabular text-[#0F2942] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    {t('startSonelgazBal')}
                  </label>
                  <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setMeterSoldeSign('dette')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        meterSoldeSign === 'dette'
                          ? 'bg-rose-700 text-white'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {t('debtMinus')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setMeterSoldeSign('avance')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                        meterSoldeSign === 'avance'
                          ? 'bg-emerald-700 text-white'
                          : 'text-slate-700 dark:text-slate-300'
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
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-sm font-mono-tabular text-[#0F2942] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                  {t('labelOpt')}
                </label>
                <input
                  type="text"
                  value={meterLibelleInput}
                  onChange={(e) => setMeterLibelleInput(e.target.value)}
                  placeholder={`${t('sourceMeter')} ${editingMeter.slot}`}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-sm text-[#0F2942] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
                />
              </div>
            </div>

            <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex gap-3 justify-end">
              <button
                type="button"
                onClick={() => setEditingMeter(null)}
                className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                type="submit"
                disabled={savingMeter}
                className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
              >
                {savingMeter ? t('saving') : t('save')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bottom Sheet / Modal centré : Relevé trimestriel complet */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={t('quarterFollowupSub')}
        >
          <form
            onSubmit={handleSaveReading}
            className="w-full max-w-full sm:max-w-lg bg-white dark:bg-slate-900 dark:border dark:border-slate-800 h-[90dvh] sm:h-auto sm:max-h-[90dvh] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-elevated-modal animate-panel-enter"
          >
            <div className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 pt-2.5 pb-4 sm:py-4 text-white shrink-0">
              <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2.5" />
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-slate-200">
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

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-4 sm:p-5 space-y-5 bg-[#EEF2F6] dark:bg-slate-950">
              {/* Compteur + Trimestre */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-4 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {meters.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      disabled={!canModifyAny || Boolean(editingReadingId)}
                      onClick={() => handleMeterSwitchInForm(m.id)}
                      className={`min-h-[44px] px-3 rounded-xl text-start transition-all border cursor-pointer disabled:opacity-80 ${
                        formMeterId === m.id
                          ? 'bg-blue-700 dark:bg-blue-600 text-white border-blue-700 dark:border-blue-500'
                          : 'bg-slate-50 dark:bg-slate-800 text-[#0F2942] dark:text-slate-100 border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold">
                        {t('meterShort')} {m.slot}
                      </div>
                      <div
                        className={`text-[11px] font-mono-tabular truncate ${
                          formMeterId === m.id ? 'text-sky-200' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {m.numeroCompteur || t('noNumberDefined')}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-5 gap-2">
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {t('yearLabel')}
                    </label>
                    <input
                      type="number"
                      min={2020}
                      max={2100}
                      disabled={!canEditTechnical}
                      value={formAnnee}
                      onChange={(e) => setFormAnnee(Number(e.target.value))}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 font-mono-tabular bg-white dark:bg-slate-950/70"
                    />
                  </div>
                  <div className="col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {t('quarterLabel')}
                    </label>
                    <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                      {([1, 2, 3, 4] as const).map((q) => (
                        <button
                          key={q}
                          type="button"
                          disabled={!canEditTechnical}
                          onClick={() => setFormTrimestre(q)}
                          className={`min-h-[34px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            formTrimestre === q
                              ? 'bg-[#16324F] dark:bg-blue-600 text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300'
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
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16324F] dark:text-slate-100">
                    {t('billPhotoTitle')}
                  </span>
                  {formPhotoFacture && canModifyAny && (
                    <button
                      type="button"
                      disabled={scanningDoc !== null}
                      onClick={() => handleSmartScan('facture')}
                      className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 text-[#16324F] dark:text-sky-300 text-xs font-semibold hover:bg-sky-100 dark:hover:bg-sky-950/80 disabled:opacity-50 cursor-pointer"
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
                      className="w-full max-h-48 object-cover rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                    />
                    {canModifyAny && (
                      <div className="flex items-center justify-between text-xs">
                        <label className="text-[#16324F] dark:text-blue-400 font-semibold cursor-pointer hover:underline">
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
                          className="text-rose-700 dark:text-rose-400 font-medium cursor-pointer"
                        >
                          {t('removePhoto')}
                        </button>
                      </div>
                    )}
                  </div>
                ) : canModifyAny ? (
                  <label className="flex items-center justify-center gap-2 min-h-[48px] px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-[#16324F] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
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
                  <p className="text-xs text-slate-400 dark:text-slate-500">{t('noPhotoAttached')}</p>
                )}
              </div>

              {/* Index & Consommation + Montant & Dates */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#16324F] dark:text-slate-100">
                    {t('indexAndBilling')}
                  </span>
                  {computedConso !== null && (
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 font-mono-tabular">
                      {t('consoLabel')} {computedConso} kWh
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                        {t('oldIndex')}
                      </label>
                      {!editingReadingId && formAncienIndex && (
                        <span
                          title={t('autoPrevHint')}
                          className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800/70 text-[10px] font-semibold text-[#16324F] dark:text-sky-300"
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
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular bg-slate-50 dark:bg-slate-950/70"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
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
                      className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular bg-white dark:bg-slate-950/70"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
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
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-base font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular bg-white dark:bg-slate-950/70"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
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
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 font-mono-tabular bg-white dark:bg-slate-950/70"
                    />
                  </div>
                  <div>
                    <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      <Calendar className="w-3 h-3" />
                      <span>{t('nextReading3m')}</span>
                    </label>
                    <input
                      type="date"
                      disabled={!canEditTechnical}
                      value={formProchainReleve}
                      onChange={(e) => setFormProchainReleve(e.target.value)}
                      className="w-full min-h-[42px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 font-mono-tabular bg-white dark:bg-slate-950/70"
                    />
                  </div>
                </div>
              </div>

              {/* Suivi financier : Montant récupéré + Payé ou pas + Photo quittance */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16324F] dark:text-slate-100">
                    {t('recoveryAndPayment')}
                  </span>
                  {Number(computedReste) > 0 ? (
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 font-mono-tabular">
                      {t('restDa')} {computedReste} {t('currencyDa')}
                    </span>
                  ) : (
                    Number(formMontantFacture) > 0 && (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {t('covered100')}
                      </span>
                    )
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {t('recoveredAmountDa')}
                    </label>
                    {canEditFinance && Number(formMontantFacture) > 0 && (
                      <button
                        type="button"
                        onClick={() => setFormMontantRecupere(formMontantFacture)}
                        className="text-[11px] font-semibold text-[#16324F] dark:text-blue-400 hover:underline cursor-pointer"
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
                    className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular bg-white dark:bg-slate-950/70 disabled:bg-slate-50 dark:disabled:bg-slate-800/50"
                  />
                </div>

                <div>
                  <span className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {t('billPaidQuestion')}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    <button
                      type="button"
                      disabled={!canEditFinance}
                      onClick={() => setFormEstPaye(false)}
                      className={`min-h-[40px] rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        !formEstPaye
                          ? 'bg-rose-700 text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300'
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
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {t('paid')}
                    </button>
                  </div>
                </div>

                {formEstPaye && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {t('paymentDate')}
                    </label>
                    <input
                      type="date"
                      disabled={!canEditFinance}
                      value={formDatePaiement}
                      onChange={(e) => setFormDatePaiement(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 font-mono-tabular bg-white dark:bg-slate-950/70"
                    />
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                      {t('receiptPhotoTitle')}
                    </span>
                    {formPhotoQuittance && canEditFinance && (
                      <button
                        type="button"
                        disabled={scanningDoc !== null}
                        onClick={() => handleSmartScan('quittance')}
                        className="inline-flex items-center gap-1 min-h-[30px] px-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold cursor-pointer"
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
                        className="w-full max-h-44 object-cover rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                      />
                      {canEditFinance && (
                        <div className="flex items-center justify-between text-xs">
                          <label className="text-[#16324F] dark:text-blue-400 font-semibold cursor-pointer hover:underline">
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
                            className="text-rose-700 dark:text-rose-400 font-medium cursor-pointer"
                          >
                            {t('removePhoto')}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : canEditFinance ? (
                    <label className="flex items-center justify-center gap-2 min-h-[46px] px-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs font-semibold text-[#16324F] dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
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
                    <p className="text-xs text-slate-400 dark:text-slate-500">{t('noReceiptAttached')}</p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                    {t('noteOptional')}
                  </label>
                  <input
                    type="text"
                    disabled={!canModifyAny}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder={t('noteAgencyPlaceholder')}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 bg-white dark:bg-slate-950/70"
                  />
                </div>
              </div>

              {currentUser.role === 'super_admin' && editingReadingId && (
                <div className="pt-1">
                  {confirmDeleteId !== editingReadingId ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(editingReadingId)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{t('deleteReadingBtn')}</span>
                    </button>
                  ) : (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 flex items-center justify-between gap-2">
                      <span className="text-xs text-rose-900 dark:text-rose-200">
                        {t('confirmDeleteQuestion')}
                      </span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs cursor-pointer"
                        >
                          {t('no')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteReading(editingReadingId)}
                          className="px-3 py-1.5 rounded-lg bg-rose-700 dark:bg-rose-600 text-white text-xs font-semibold cursor-pointer"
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
            <div className="shrink-0 px-5 py-3.5 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {canModifyAny ? t('cancel') : t('close')}
              </button>
              {canModifyAny && (
                <button
                  type="submit"
                  disabled={savingReading}
                  className="flex-1 min-h-[44px] px-5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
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
