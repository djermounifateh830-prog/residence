import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  Eye,
  Info,
  Layers,
  Lightbulb,
  RotateCcw,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  ApartmentQuarterReadingItem,
  BillingQuarterSummary,
} from '../types';
import { useI18n } from '../lib/i18n';

interface BillingBreakdownModalProps {
  isOpen: boolean;
  quarters: BillingQuarterSummary[];
  activeQuarter: BillingQuarterSummary | null;
  focusedReading: ApartmentQuarterReadingItem | null;
  readings?: ApartmentQuarterReadingItem[];
  onSelectQuarterId?: (quarterId: number) => void;
  onClose: () => void;
}

function fmtNum(raw: string | number | null | undefined, maxDecimals = 2): string {
  if (raw === null || raw === undefined || raw === '') return '0';
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num)) return '0';
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(num);
}

function fmtSigned(num: number, maxDecimals = 2): string {
  if (!Number.isFinite(num) || Math.abs(num) < 0.005) return '0';
  const absFormatted = fmtNum(Math.abs(num), maxDecimals);
  return num < 0 ? `−${absFormatted}` : `+${absFormatted}`;
}

const EXAMPLE_QUARTER: BillingQuarterSummary = {
  id: -1,
  annee: 2026,
  trimestre: 4,
  statut: 'ouvert',
  repartitionCommuns: 'occupes',
  tauxCommunsNonOccupe: 0,
  sources: [
    {
      slot: 1,
      libelle: 'Compteur Source 1',
      numeroCompteur: '001',
      ancienIndex: '12000',
      nouveauIndex: '15000',
      consoKwh: '3000',
      montantFacture: '15000',
      hasReading: true,
    },
    {
      slot: 2,
      libelle: 'Compteur Source 2',
      numeroCompteur: '002',
      ancienIndex: '22000',
      nouveauIndex: '24000',
      consoKwh: '2000',
      montantFacture: '10000',
      hasReading: true,
    },
  ],
  totalSourceConsoKwh: '5000',
  totalSourceFactureDa: '25000',
  prixUnitaireDa: '5',
  totalSousCompteursKwh: '4000',
  consoLieuxCommunsKwh: '1000',
  montantLieuxCommunsDa: '5000',
  totalLots: 30,
  occupiedLots: 25,
  vacantLots: 5,
  nbLotsPartageCommuns: 25,
  totalPartsCommuns: '25',
  partCommunsParLotDa: '200',
  partCommunsNonOccupeDa: '0',
  readingsSaisisCount: 25,
  totalMontantFactureLotsDa: '25000',
  finalizedAt: null,
};

const EXAMPLE_READING: ApartmentQuarterReadingItem = {
  id: -1,
  quarterId: -1,
  apartmentId: -1,
  lotOrder: 1,
  bloc: 'B',
  numero: '29',
  occupantNom: '',
  coefficient: '1',
  statutOccupation: 'occupe',
  partageCommuns: true,
  partCommunsPoids: 100,
  ancienIndex: '1200',
  nouveauIndex: '1350',
  consoKwh: '150',
  montantConso: '750',
  montantCommuns: '200',
  montantTotal: '950',
  factureGeneree: false,
  soldeActuelElectricite: '-500.00',
  isOwnApartment: true,
  peutSaisirIndex: false,
};

export function BillingBreakdownModal({
  isOpen,
  quarters,
  activeQuarter,
  focusedReading,
  readings = [],
  onSelectQuarterId,
  onClose,
}: BillingBreakdownModalProps) {
  const { t } = useI18n();
  const [showExample, setShowExample] = useState(false);
  const [selectedPreviewAptId, setSelectedPreviewAptId] = useState<number | null>(
    null
  );

  useEffect(() => {
    if (!isOpen) {
      setShowExample(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (focusedReading) {
      setSelectedPreviewAptId(focusedReading.apartmentId);
    } else if (readings.length > 0 && selectedPreviewAptId === null) {
      setSelectedPreviewAptId(readings[0].apartmentId);
    }
  }, [focusedReading, readings, selectedPreviewAptId]);

  const resolvedRealReading = useMemo(() => {
    if (focusedReading) return focusedReading;
    if (readings.length === 0) return null;
    if (selectedPreviewAptId !== null) {
      const found = readings.find((r) => r.apartmentId === selectedPreviewAptId);
      if (found) return found;
    }
    return readings[0];
  }, [focusedReading, readings, selectedPreviewAptId]);

  if (!isOpen) return null;

  const hasUnitPrice =
    activeQuarter !== null && Number(activeQuarter.prixUnitaireDa) > 0;
  const da = t('currencyDa');

  const displayQuarter = showExample ? EXAMPLE_QUARTER : activeQuarter;
  const displayReading = showExample ? EXAMPLE_READING : resolvedRealReading;

  const src1 = displayQuarter?.sources[0];
  const src2 = displayQuarter?.sources[1];

  const subMetersMoneyApprox = displayQuarter
    ? Number(displayQuarter.totalSousCompteursKwh) *
      Number(displayQuarter.prixUnitaireDa)
    : 0;

  const showIncompleteReadingsHint =
    !showExample &&
    displayQuarter !== null &&
    displayQuarter.statut === 'ouvert' &&
    displayQuarter.occupiedLots > 0 &&
    displayQuarter.readingsSaisisCount < displayQuarter.occupiedLots &&
    Number(displayQuarter.totalSourceConsoKwh) > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/55 dark:bg-black/70 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={t('billingDetailsTitle')}
    >
      <div className="w-full sm:max-w-lg max-h-[92dvh] bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter">
        {/* En-tête sobre */}
        <div className="bg-[#16324F] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 pt-2.5 pb-4 sm:py-4 text-white shrink-0">
          <div className="sm:hidden w-10 h-1 bg-white/30 rounded-full mx-auto mb-2.5" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-sky-200 shrink-0" />
                <h2 className="text-base sm:text-lg font-bold tracking-tight">
                  {t('billingDetailsTitle')}
                </h2>
              </div>
              <p className="text-xs text-sky-200/90 mt-0.5">
                {t('billingDetailsSub')}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('close')}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-sky-100 hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain p-3.5 sm:p-5 space-y-3.5 bg-[#F4F6F9] dark:bg-slate-950">
          {!displayQuarter ? (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {t('quarterNotOpenedYet')}
            </div>
          ) : (
            <>
              {/* Période ou bandeau mode exemple */}
              {showExample ? (
                <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#16324F] dark:text-sky-200">
                    {t('exampleScenarioBadge')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowExample(false)}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-xs font-semibold hover:bg-[#1E4266] dark:hover:bg-blue-500 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{t('exampleScenarioHide')}</span>
                  </button>
                </div>
              ) : (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-control">
                  <div className="flex items-center gap-2">
                    {quarters.length > 1 && onSelectQuarterId ? (
                      <select
                        value={displayQuarter.id}
                        onChange={(e) =>
                          onSelectQuarterId(Number(e.target.value))
                        }
                        className="min-h-[36px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/70 text-xs font-bold text-[#16324F] dark:text-slate-100 font-mono-tabular"
                      >
                        {quarters.map((q) => (
                          <option key={q.id} value={q.id}>
                            {t('quarterPrefix')}
                            {q.trimestre} {q.annee}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-sm font-bold text-[#16324F] dark:text-slate-100 font-mono-tabular">
                        {t('quarterPrefix')}
                        {displayQuarter.trimestre} {displayQuarter.annee}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                        displayQuarter.statut === 'cloture'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70'
                          : 'bg-sky-50 dark:bg-sky-950/50 text-[#16324F] dark:text-sky-300 border border-sky-200 dark:border-sky-800/70'
                      }`}
                    >
                      {displayQuarter.statut === 'cloture'
                        ? t('quarterClosedStatus')
                        : t('quarterOpenStatus')}
                    </span>
                  </div>

                  <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-400">
                    {displayQuarter.readingsSaisisCount}/
                    {displayQuarter.totalLots} {t('lotsUnit')}
                  </span>
                </div>
              )}

              {!showExample && !hasUnitPrice && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-200 text-xs leading-relaxed space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                    <span>{t('noSourceBillWarning')}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowExample(true)}
                    className="w-full min-h-[38px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-[#16324F] dark:text-slate-100 font-semibold text-xs inline-flex items-center justify-center gap-1.5 hover:bg-amber-100/50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{t('exampleScenarioBtn')}</span>
                  </button>
                </div>
              )}

              {/* ÉTAPE 1 : Chaque compteur source avec sa soustraction (Nouveau - Ancien = Conso) et sa facture, puis l'addition des deux */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 space-y-3 shadow-control">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#16324F] dark:text-slate-100">
                    <Zap className="w-4 h-4 text-[#16324F] dark:text-blue-400 shrink-0" />
                    <span>{t('step1SourcesTitle')}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {t('step1PlainDesc')}
                  </p>
                </div>

                <div className="space-y-2.5">
                  {displayQuarter.sources.map((src) => (
                    <div
                      key={src.slot}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-bold text-[#16324F] dark:text-slate-100">
                          {src.slot === 1 ? t('meter1') : t('meter2')}
                          {src.numeroCompteur ? (
                            <span className="font-mono-tabular text-slate-500 dark:text-slate-400 font-normal ms-1.5">
                              (N° {src.numeroCompteur})
                            </span>
                          ) : null}
                        </span>
                        {!src.hasReading && (
                          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            {t('notEntered')}
                          </span>
                        )}
                      </div>

                      {/* Ligne 1 : Soustraction très claire Nouveau - Ancien = Conso */}
                      <div className="bg-white dark:bg-slate-900 rounded-xl p-2.5 border border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>
                            {t('simpleNewShort')} − {t('simpleOldShort')} ={' '}
                            {t('simpleConsoShort')}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span
                            dir="ltr"
                            className="text-xs sm:text-sm font-mono-tabular text-slate-700 dark:text-slate-300"
                          >
                            {src.hasReading ? fmtNum(src.nouveauIndex, 2) : '0'}{' '}
                            −{' '}
                            {src.hasReading ? fmtNum(src.ancienIndex, 2) : '0'}
                          </span>
                          <span
                            dir="ltr"
                            className="text-sm font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-400"
                          >
                            = {fmtNum(src.consoKwh, 2)} kWh
                          </span>
                        </div>
                      </div>

                      {/* Ligne 2 : Montant exact de la facture de CE compteur */}
                      <div className="bg-white dark:bg-slate-900 rounded-xl px-2.5 py-2 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                          {t('meterBillLabel')} (
                          {src.slot === 1 ? t('meter1') : t('meter2')})
                        </span>
                        <span
                          dir="ltr"
                          className="text-sm font-extrabold font-mono-tabular text-[#16324F] dark:text-slate-100"
                        >
                          {fmtNum(src.montantFacture, 2)} {da}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Addition claire des 2 compteurs */}
                <div className="p-3 rounded-xl bg-[#16324F]/5 dark:bg-slate-800/80 border border-[#16324F]/20 dark:border-slate-700 space-y-2 text-xs sm:text-sm">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {t('bothMetersSumKwh')}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-bold text-[#16324F] dark:text-slate-100"
                    >
                      {fmtNum(src1?.consoKwh ?? 0, 2)} +{' '}
                      {fmtNum(src2?.consoKwh ?? 0, 2)} ={' '}
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {fmtNum(displayQuarter.totalSourceConsoKwh, 2)} kWh
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 flex-wrap pt-1.5 border-t border-[#16324F]/15 dark:border-slate-700">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {t('bothMetersSumDa')}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-extrabold text-[#16324F] dark:text-slate-100"
                    >
                      {fmtNum(src1?.montantFacture ?? 0, 2)} +{' '}
                      {fmtNum(src2?.montantFacture ?? 0, 2)} ={' '}
                      {fmtNum(displayQuarter.totalSourceFactureDa, 2)} {da}
                    </span>
                  </div>
                </div>
              </div>

              {/* ÉTAPE 2 : Formule simple du prix de 1 kWh */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 space-y-2.5 shadow-control">
                <div className="flex items-center gap-2 text-sm font-bold text-[#16324F] dark:text-slate-100">
                  <Calculator className="w-4 h-4 text-[#16324F] dark:text-blue-400 shrink-0" />
                  <span>{t('step2UnitPriceTitle')}</span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('formulaUnitPriceExplain')}
                </p>

                <div className="p-3 rounded-xl bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200/70 dark:border-sky-800/60 text-center space-y-1">
                  <div
                    dir="ltr"
                    className="text-xs sm:text-sm font-mono-tabular text-slate-700 dark:text-slate-300"
                  >
                    {fmtNum(displayQuarter.totalSourceFactureDa, 2)} {da} ÷{' '}
                    {fmtNum(displayQuarter.totalSourceConsoKwh, 2)} kWh
                  </div>
                  <div
                    dir="ltr"
                    className="text-base sm:text-lg font-extrabold font-mono-tabular text-[#16324F] dark:text-sky-200"
                  >
                    = {fmtNum(displayQuarter.prixUnitaireDa, 3)} {da} / kWh
                  </div>
                </div>
              </div>

              {/* ÉTAPE 3 : Formule simple des parties communes */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-3.5 sm:p-4 space-y-2.5 shadow-control">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 text-sm font-bold text-[#16324F] dark:text-slate-100">
                    <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>{t('step3CommonsTitle')}</span>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {t('formulaCommonsExplain')}
                </p>

                {showIncompleteReadingsHint && (
                  <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-200 text-[11px] leading-relaxed">
                    <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      {t('incompleteReadingsNotice')} (
                      <strong className="font-mono-tabular">
                        {displayQuarter.readingsSaisisCount}/
                        {displayQuarter.occupiedLots}
                      </strong>
                      )
                    </span>
                  </div>
                )}

                <div className="space-y-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/75 rounded-xl p-3 border border-slate-200/70 dark:border-slate-700/70">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">
                      {t('totalSourcesLabel')}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {fmtNum(displayQuarter.totalSourceConsoKwh, 2)} kWh
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-600 dark:text-slate-400">
                      − {t('subMetersSumLabel')}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-semibold text-slate-900 dark:text-slate-100"
                    >
                      {fmtNum(displayQuarter.totalSousCompteursKwh, 2)} kWh
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-700 font-bold text-[#16324F] dark:text-slate-100">
                    <span>= {t('commonsConsoLabel')}</span>
                    <span dir="ltr" className="font-mono-tabular">
                      {fmtNum(displayQuarter.consoLieuxCommunsKwh, 2)} kWh
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 text-xs sm:text-sm">
                    <span dir="ltr" className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {fmtNum(displayQuarter.consoLieuxCommunsKwh, 2)} kWh ×{' '}
                      {fmtNum(displayQuarter.prixUnitaireDa, 3)} {da}
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-extrabold text-[#16324F] dark:text-slate-100"
                    >
                      = {fmtNum(displayQuarter.montantLieuxCommunsDa, 2)} {da}
                    </span>
                  </div>

                  {/* Vérification équivalente par différence de montants */}
                  {Number(displayQuarter.prixUnitaireDa) > 0 && (
                    <div className="pt-1.5 border-t border-slate-200/60 dark:border-slate-700/60 text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                      <div>{t('commonsEquivalentNote')}</div>
                      <div dir="ltr" className="font-mono-tabular text-slate-600 dark:text-slate-300">
                        {fmtNum(displayQuarter.totalSourceFactureDa, 2)} {da} −{' '}
                        {fmtNum(subMetersMoneyApprox, 2)} {da} ≈{' '}
                        {fmtNum(displayQuarter.montantLieuxCommunsDa, 2)} {da}
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-3 rounded-xl bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 space-y-2">
                  {(() => {
                    const vacantReadings = !showExample
                      ? readings.filter((r) => r.statutOccupation === 'non_occupe')
                      : [];
                    const distinctVacantTiers = Array.from(
                      new Set(vacantReadings.map((r) => r.partCommunsPoids))
                    );
                    const hasCustomPerLotRates =
                      vacantReadings.length > 0 &&
                      (distinctVacantTiers.length > 1 ||
                        (distinctVacantTiers.length === 1 &&
                          distinctVacantTiers[0] !==
                            displayQuarter.tauxCommunsNonOccupe));

                    if (hasCustomPerLotRates) {
                      return (
                        <>
                          <p className="text-[11px] text-amber-950/90 dark:text-amber-200 leading-relaxed">
                            {t('mixedRatesPartsLabel')} :{' '}
                            <strong dir="ltr" className="font-mono-tabular">
                              {displayQuarter.totalPartsCommuns} {t('partsWord')}
                            </strong>
                          </p>
                          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm flex-wrap">
                            <span className="text-amber-950 dark:text-amber-100 font-medium">
                              {t('occupiedShareLabel')} (
                              <span dir="ltr" className="font-mono-tabular">
                                {fmtNum(displayQuarter.montantLieuxCommunsDa, 2)}{' '}
                                {da} ÷ {displayQuarter.totalPartsCommuns}
                              </span>
                              )
                            </span>
                            <span
                              dir="ltr"
                              className="font-mono-tabular font-extrabold text-amber-950 dark:text-amber-100 shrink-0"
                            >
                              = {fmtNum(displayQuarter.partCommunsParLotDa, 2)}{' '}
                              {da}
                            </span>
                          </div>
                        </>
                      );
                    }

                    return displayQuarter.tauxCommunsNonOccupe > 0 &&
                      displayQuarter.tauxCommunsNonOccupe < 100 &&
                      displayQuarter.vacantLots > 0 ? (
                      <>
                        <p className="text-[11px] text-amber-950/90 dark:text-amber-200 leading-relaxed">
                          {t('weightedPartsFormulaNote')}{' '}
                          <strong dir="ltr" className="font-mono-tabular">
                            {displayQuarter.tauxCommunsNonOccupe}%
                          </strong>{' '}
                          :{' '}
                          <span dir="ltr" className="font-mono-tabular font-semibold">
                            ({displayQuarter.occupiedLots} × 1) + (
                            {displayQuarter.vacantLots} ×{' '}
                            {displayQuarter.tauxCommunsNonOccupe}%) ={' '}
                            {displayQuarter.totalPartsCommuns} {t('partsWord')}
                          </span>
                        </p>
                        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm flex-wrap">
                          <span className="text-amber-950 dark:text-amber-100 font-medium">
                            {t('occupiedShareLabel')} (
                            <span dir="ltr" className="font-mono-tabular">
                              {fmtNum(displayQuarter.montantLieuxCommunsDa, 2)}{' '}
                              {da} ÷ {displayQuarter.totalPartsCommuns}
                            </span>
                            )
                          </span>
                          <span
                            dir="ltr"
                            className="font-mono-tabular font-extrabold text-amber-950 dark:text-amber-100 shrink-0"
                          >
                            = {fmtNum(displayQuarter.partCommunsParLotDa, 2)} {da}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm flex-wrap pt-1.5 border-t border-amber-200/70 dark:border-amber-800/60">
                          <span className="text-amber-950 dark:text-amber-100 font-medium">
                            {t('vacantShareLabel')} (
                            <span dir="ltr" className="font-mono-tabular">
                              {displayQuarter.tauxCommunsNonOccupe}%
                            </span>
                            )
                          </span>
                          <span
                            dir="ltr"
                            className="font-mono-tabular font-extrabold text-amber-950 dark:text-amber-100 shrink-0"
                          >
                            = {fmtNum(displayQuarter.partCommunsNonOccupeDa, 2)}{' '}
                            {da}
                          </span>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-2 text-xs sm:text-sm flex-wrap">
                          <span className="text-amber-950 dark:text-amber-100 font-medium">
                            <span dir="ltr" className="font-mono-tabular">
                              {fmtNum(displayQuarter.montantLieuxCommunsDa, 2)}{' '}
                              {da} ÷{' '}
                              <strong>
                                {displayQuarter.nbLotsPartageCommuns}
                              </strong>
                            </span>{' '}
                            {t('participatingLotsLabel')}
                          </span>
                          <span
                            dir="ltr"
                            className="font-mono-tabular font-extrabold text-amber-950 dark:text-amber-100 shrink-0"
                          >
                            = {fmtNum(displayQuarter.partCommunsParLotDa, 2)} {da}
                          </span>
                        </div>
                        <p className="text-[11px] text-amber-900/80 dark:text-amber-200/85">
                          {displayQuarter.tauxCommunsNonOccupe === 100
                            ? t('allLotsShareNote')
                            : t('emptyLotsZeroNote')}
                        </p>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* ÉTAPE 4 : Facture de l'appartement + Calcul avec le solde */}
              {displayReading && (
                <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-[#16324F]/25 dark:border-blue-500/40 p-3.5 sm:p-4 space-y-3 shadow-control">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#16324F] dark:text-slate-100">
                      <Layers className="w-4 h-4 text-[#16324F] dark:text-blue-400 shrink-0" />
                      <span>
                        {t('step4LotBillTitle')} ({t('apptPrefix')}{' '}
                        {displayReading.numero})
                      </span>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                        displayReading.statutOccupation === 'occupe'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {displayReading.statutOccupation === 'occupe'
                        ? t('occupied')
                        : `${t('empty')} (${displayReading.partCommunsPoids}%)`}
                    </span>
                  </div>

                  {/* Sélecteur d'appartement pour les responsables */}
                  {!showExample && !focusedReading && readings.length > 1 && (
                    <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/75 rounded-xl px-3 py-2 border border-slate-200/70 dark:border-slate-700/70">
                      <label
                        htmlFor="preview-apt-select"
                        className="text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        {t('chooseAptPreviewLabel')}
                      </label>
                      <select
                        id="preview-apt-select"
                        value={displayReading.apartmentId}
                        onChange={(e) =>
                          setSelectedPreviewAptId(Number(e.target.value))
                        }
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-xs font-bold text-[#16324F] dark:text-slate-100 font-mono-tabular"
                      >
                        {readings.map((r) => (
                          <option key={r.apartmentId} value={r.apartmentId}>
                            {t('apptPrefix')} {r.numero} ({r.bloc})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {t('formulaLotExplain')}
                  </p>

                  {/* Soustraction claire pour le sous-compteur de l'appartement */}
                  <div className="bg-slate-50 dark:bg-slate-800/75 rounded-xl p-3 border border-slate-200/70 dark:border-slate-700/70 space-y-1.5">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {t('simpleNewShort')} − {t('simpleOldShort')} ={' '}
                      {t('personalConsoLabel')}
                    </div>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span
                        dir="ltr"
                        className="text-xs sm:text-sm font-mono-tabular text-slate-700 dark:text-slate-300"
                      >
                        {displayReading.nouveauIndex !== null
                          ? fmtNum(displayReading.nouveauIndex, 2)
                          : '0'}{' '}
                        − {fmtNum(displayReading.ancienIndex, 2)}
                        {Number(displayReading.coefficient) !== 1
                          ? ` × ${fmtNum(displayReading.coefficient, 2)}`
                          : ''}
                      </span>
                      <span
                        dir="ltr"
                        className="text-sm font-extrabold font-mono-tabular text-emerald-700 dark:text-emerald-400"
                      >
                        = {fmtNum(displayReading.consoKwh, 2)} kWh
                      </span>
                    </div>
                  </div>

                  {/* Addition en DA très claire */}
                  <div className="space-y-2 text-xs sm:text-sm bg-slate-50 dark:bg-slate-800/75 rounded-xl p-3 border border-slate-200/70 dark:border-slate-700/70">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-slate-700 dark:text-slate-300">
                        {t('yourElectricityShort')} (
                        <span dir="ltr" className="font-mono-tabular">
                          {fmtNum(displayReading.consoKwh, 2)} ×{' '}
                          {fmtNum(displayQuarter.prixUnitaireDa, 3)}
                        </span>
                        )
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono-tabular font-bold text-[#16324F] dark:text-slate-100"
                      >
                        {fmtNum(displayReading.montantConso, 2)} {da}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-slate-700 dark:text-slate-300">
                        {t('plusCommonsShort')}
                        {displayReading.statutOccupation === 'non_occupe' &&
                        displayReading.partCommunsPoids > 0 &&
                        displayReading.partCommunsPoids < 100
                          ? ` (${displayReading.partCommunsPoids}%)`
                          : ''}
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono-tabular font-bold text-[#16324F] dark:text-slate-100"
                      >
                        {displayReading.partageCommuns
                          ? `${fmtNum(displayReading.montantCommuns, 2)} ${da}`
                          : t('exemptVacantZeroPct')}
                      </span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-semibold">
                      {t('quarterBillTotalLabel')}
                    </span>
                    <span
                      dir="ltr"
                      className="text-base sm:text-lg font-extrabold font-mono-tabular shrink-0"
                    >
                      = {fmtNum(displayReading.montantTotal, 2)} {da}
                    </span>
                  </div>

                  {/* Calcul exact avec le solde de l'appartement */}
                  {displayReading.soldeActuelElectricite !== null &&
                    (() => {
                      const soldeNum = Number(
                        displayReading.soldeActuelElectricite
                      );
                      const billNum = Number(displayReading.montantTotal);
                      const projectedAfter = soldeNum - billNum;
                      const finalBalance = displayReading.factureGeneree
                        ? soldeNum
                        : projectedAfter;
                      const isDebt = finalBalance < -0.005;
                      const isAdvance = finalBalance > 0.005;

                      return (
                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/75 border border-slate-200 dark:border-slate-700 space-y-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-[#16324F] dark:text-slate-100">
                            <Wallet className="w-3.5 h-3.5 shrink-0" />
                            <span>{t('balanceAndPayTitle')}</span>
                          </div>

                          {displayReading.factureGeneree ? (
                            <>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                                {t('alreadyBilledClosedNote')}
                              </p>
                              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                                <span className="text-slate-700 dark:text-slate-300">
                                  {t('currentBalanceLabel')}
                                </span>
                                <span
                                  dir="ltr"
                                  className={`font-mono-tabular font-bold ${
                                    isDebt
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : isAdvance
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  {fmtSigned(soldeNum, 2)} {da}
                                </span>
                              </div>
                            </>
                          ) : (
                            <div className="space-y-1.5 text-xs sm:text-sm">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-600 dark:text-slate-400">
                                  {t('currentBalanceBeforeBill')}
                                </span>
                                <span
                                  className={`font-mono-tabular font-semibold ${
                                    soldeNum < -0.005
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : soldeNum > 0.005
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  <span dir="ltr">
                                    {fmtSigned(soldeNum, 2)} {da}
                                  </span>
                                  {soldeNum < -0.005
                                    ? ` (${t('debtLabelShort')})`
                                    : soldeNum > 0.005
                                      ? ` (${t('advanceLabelShort')})`
                                      : ''}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-600 dark:text-slate-400">
                                  {t('minusQuarterBill')}
                                </span>
                                <span
                                  dir="ltr"
                                  className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200"
                                >
                                  − {fmtNum(billNum, 2)} {da}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-700 font-bold">
                                <span className="text-[#16324F] dark:text-slate-100">
                                  {t('newBalanceResult')}
                                </span>
                                <span
                                  dir="ltr"
                                  className={`font-mono-tabular ${
                                    isDebt
                                      ? 'text-rose-700 dark:text-rose-400'
                                      : isAdvance
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-[#16324F] dark:text-slate-100'
                                  }`}
                                >
                                  {fmtSigned(projectedAfter, 2)} {da}
                                </span>
                              </div>
                            </div>
                          )}

                          {isDebt ? (
                            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-rose-900 dark:text-rose-200">
                              <span>{t('amountToPayToSettle')}</span>
                              <span dir="ltr" className="font-mono-tabular shrink-0">
                                {fmtNum(Math.abs(finalBalance), 2)} {da}
                              </span>
                            </div>
                          ) : (
                            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800/70 text-xs font-semibold text-emerald-900 dark:text-emerald-200 space-y-0.5">
                              <div className="flex items-center gap-1.5">
                                <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                                <span>{t('upToDateZeroToPay')}</span>
                              </div>
                              {isAdvance && (
                                <p className="text-[11px] text-emerald-800 dark:text-emerald-300 ps-5.5">
                                  {t('advanceRemainingNote')}{' '}
                                  <strong dir="ltr" className="font-mono-tabular">
                                    +{fmtNum(finalBalance, 2)} {da}
                                  </strong>
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
