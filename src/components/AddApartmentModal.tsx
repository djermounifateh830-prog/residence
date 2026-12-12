import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Building2, Check, X } from 'lucide-react';
import { Apartment } from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import {
  BlocRange,
  detectBlocFromNumero,
  isApartmentAttributed,
  suggestFloorFromNumero,
} from '../lib/residence';
import { useI18n } from '../lib/i18n';

interface AddApartmentModalProps {
  isOpen: boolean;
  apartments: Apartment[];
  blocRanges: BlocRange[];
  authCred: AuthCredential;
  onClose: () => void;
  onSuccess: () => Promise<void>;
  onOpenExistingApartment?: (apt: Apartment) => void;
}

export function AddApartmentModal({
  isOpen,
  apartments,
  blocRanges,
  authCred,
  onClose,
  onSuccess,
  onOpenExistingApartment,
}: AddApartmentModalProps) {
  const { t, trRole } = useI18n();
  const [numero, setNumero] = useState('');
  const [bloc, setBloc] = useState<'A' | 'B' | 'C'>('A');
  const [blocAuto, setBlocAuto] = useState(false);
  const [prefilledExisting, setPrefilledExisting] = useState(false);
  const [etage, setEtage] = useState('1');
  const [occupantNom, setOccupantNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [sousCompteurSerie, setSousCompteurSerie] = useState('');
  const [statutOccupation, setStatutOccupation] = useState<'occupe' | 'non_occupe'>('occupe');
  const [poids, setPoids] = useState<0 | 25 | 50 | 75 | 100>(100);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setError(null);
    }
  }, [isOpen]);

  const unattributedLots = useMemo(
    () =>
      [...apartments]
        .filter((a) => !isApartmentAttributed(a))
        .sort((a, b) =>
          String(a.numero || '').localeCompare(String(b.numero || ''), 'fr', {
            numeric: true,
            sensitivity: 'base',
          })
        ),
    [apartments]
  );

  const selectedRange = useMemo(
    () => blocRanges.find((r) => r.bloc === bloc) ?? null,
    [blocRanges, bloc]
  );

  const existingLot = useMemo(() => {
    const trimmed = numero.trim().toLowerCase();
    if (!trimmed) return null;
    return (
      apartments.find((a) => a.numero.trim().toLowerCase() === trimmed) || null
    );
  }, [apartments, numero]);

  const existingAttributed = Boolean(
    existingLot && isApartmentAttributed(existingLot)
  );

  const duplicateMeterLot = useMemo(() => {
    const clean = sousCompteurSerie.trim().toLowerCase();
    if (!clean) return null;
    return (
      apartments.find(
        (a) =>
          a.id !== existingLot?.id &&
          a.sousCompteurSerie.trim().toLowerCase() === clean
      ) || null
    );
  }, [apartments, sousCompteurSerie, existingLot]);

  const partialOwnerWarning = Boolean(
    (occupantNom.trim() && !telephone.trim()) ||
      (!occupantNom.trim() && telephone.trim())
  );

  const rangeHint = useMemo(() => {
    const trimmed = numero.trim();
    const num = /^\d+$/.test(trimmed) ? Number(trimmed) : null;
    const detected = trimmed ? detectBlocFromNumero(trimmed, blocRanges) : null;

    if (existingLot && existingAttributed) {
      return {
        tone: 'warn' as const,
        text: t('alreadyAttributedAlert')
          .replace('{num}', existingLot.numero)
          .replace('{bloc}', existingLot.bloc),
      };
    }

    if (prefilledExisting && existingLot) {
      return {
        tone: 'ok' as const,
        text: t('unattributedReadyHint')
          .replace('{num}', existingLot.numero)
          .replace('{bloc}', existingLot.bloc),
      };
    }

    if (blocAuto && selectedRange && selectedRange.count > 0) {
      return {
        tone: 'ok' as const,
        text: `Bloc ${bloc} détecté (plage ${selectedRange.start}–${selectedRange.end})`,
      };
    }

    if (num !== null && detected && detected !== bloc) {
      const other = blocRanges.find((r) => r.bloc === detected);
      return {
        tone: 'warn' as const,
        text: other
          ? `Le N° ${num} correspond au Bloc ${detected} (${other.start}–${other.end}).`
          : `Le N° ${num} correspond au Bloc ${detected}.`,
      };
    }

    if (
      num !== null &&
      selectedRange &&
      selectedRange.count > 0 &&
      (num < selectedRange.start || num > selectedRange.end)
    ) {
      return {
        tone: 'warn' as const,
        text: `Hors plage du Bloc ${bloc} (${selectedRange.start}–${selectedRange.end}).`,
      };
    }

    if (selectedRange && selectedRange.count > 0) {
      return {
        tone: 'neutral' as const,
        text: `Plage Bloc ${bloc} : ${selectedRange.start}–${selectedRange.end}`,
      };
    }

    return {
      tone: 'neutral' as const,
      text: `Aucun lot configuré dans le Bloc ${bloc}`,
    };
  }, [
    numero,
    bloc,
    blocAuto,
    prefilledExisting,
    existingLot,
    existingAttributed,
    blocRanges,
    selectedRange,
    t,
  ]);

  if (!isOpen) return null;

  const numeroPlaceholder =
    unattributedLots.length > 0
      ? `Ex: ${unattributedLots[0].numero}`
      : selectedRange && selectedRange.count > 0
        ? `Ex: ${selectedRange.end + 1}`
        : 'N° du lot';

  const applyLotSelection = (val: string) => {
    setNumero(val);
    setError(null);
    const trimmed = val.trim().toLowerCase();
    const existing = trimmed
      ? apartments.find((a) => a.numero.trim().toLowerCase() === trimmed)
      : undefined;

    if (existing) {
      setBloc(existing.bloc);
      setEtage(['1', '2', '3', '4', '5', '6'].includes(existing.etage) ? existing.etage : '1');
      setOccupantNom(existing.occupantNom);
      setTelephone(existing.telephone);
      setSousCompteurSerie(existing.sousCompteurSerie);
      setStatutOccupation(existing.statutOccupation);
      setPoids(
        existing.statutOccupation === 'occupe' ? 100 : (existing.poids ?? 0)
      );
      setBlocAuto(true);
      setPrefilledExisting(true);
      return;
    }

    setPrefilledExisting(false);
    const detected = detectBlocFromNumero(val, blocRanges);
    if (detected) {
      setBloc(detected);
      setBlocAuto(true);
      const suggestedFloor = suggestFloorFromNumero(val, blocRanges);
      if (suggestedFloor) setEtage(suggestedFloor);
    } else {
      setBlocAuto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (existingAttributed && existingLot) {
      setError(
        t('alreadyAttributedAlert')
          .replace('{num}', existingLot.numero)
          .replace('{bloc}', existingLot.bloc)
      );
      return;
    }
    if (duplicateMeterLot) {
      setError(
        t('duplicateMeterWarn')
          .replace('{num}', duplicateMeterLot.numero)
          .replace('{bloc}', duplicateMeterLot.bloc)
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/apartments', {
        method: 'POST',
        body: JSON.stringify({
          numero,
          bloc,
          etage,
          occupantNom,
          telephone,
          sousCompteurSerie,
          statutOccupation,
          poids: statutOccupation === 'occupe' ? 100 : poids,
        }),
      });
      setNumero('');
      setOccupantNom('');
      setTelephone('');
      setSousCompteurSerie('');
      setStatutOccupation('occupe');
      setPoids(100);
      setBlocAuto(false);
      setPrefilledExisting(false);
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Saisir ou mettre à jour un appartement"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-full sm:max-w-lg max-h-[90dvh] bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
      >
        {/* En-tête fixe */}
        <div className="shrink-0 bg-[#16324F] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 pt-2.5 pb-3.5 sm:py-3.5 text-white shadow-sm">
          <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-sky-200/90 font-medium">
                {t('addLotModalSub')}
              </p>
              <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
                <Building2 className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{t('addLotModalTitle')}</span>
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
          {error && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs sm:text-sm"
            >
              {error}
            </div>
          )}

          {/* Sélecteur intelligent des lots non attribués uniquement */}
          {apartments.length > 0 && (
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/70 space-y-2">
              <label className="block text-xs font-semibold text-[#0F2942] dark:text-slate-200">
                {t('unattributedPickerLabel')} ({unattributedLots.length})
              </label>
              {unattributedLots.length > 0 ? (
                <select
                  value={existingLot && !existingAttributed ? existingLot.numero : ''}
                  onChange={(e) => {
                    if (e.target.value) {
                      applyLotSelection(e.target.value);
                    }
                  }}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-[#0F2942] dark:text-slate-100 font-mono-tabular shadow-control focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
                >
                  <option value="">
                    {t('chooseUnattributedPlaceholder').replace(
                      '{count}',
                      String(unattributedLots.length)
                    )}
                  </option>
                  {unattributedLots.map((a) => (
                    <option key={a.id} value={a.numero}>
                      {t('apptPrefix')} {a.numero} · {t('colBloc')} {a.bloc} · {t('floor')}{' '}
                      {a.etage || '—'}
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {t('allExistingAttributedHint').replace(
                    '{count}',
                    String(apartments.length)
                  )}
                </p>
              )}
            </div>
          )}

          {/* Alerte si le numéro saisi est déjà attribué */}
          {existingLot && existingAttributed && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-300 dark:border-amber-700/80 text-xs text-amber-950 dark:text-amber-100 space-y-2"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">
                    {t('alreadyAttributedAlert')
                      .replace('{num}', existingLot.numero)
                      .replace('{bloc}', existingLot.bloc)}
                  </p>
                  <p className="mt-0.5 text-amber-900/90 dark:text-amber-200/90">
                    {existingLot.occupantNom || t('ownerToEnterShort')}
                    {existingLot.telephone ? ` · ${existingLot.telephone}` : ''}
                    {existingLot.assignedUserRole
                      ? ` · ${trRole(existingLot.assignedUserRole)}`
                      : ''}
                  </p>
                </div>
              </div>
              {onOpenExistingApartment && (
                <button
                  type="button"
                  onClick={() => onOpenExistingApartment(existingLot)}
                  className="min-h-[36px] px-3.5 rounded-lg bg-amber-900 dark:bg-amber-600 text-white text-xs font-bold hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer"
                >
                  {t('openExistingLotBtn').replace('{num}', existingLot.numero)}
                </button>
              )}
            </div>
          )}

          {/* Zone identification */}
          <div className="p-3.5 rounded-2xl bg-[#F4F6F9] dark:bg-slate-800/75 dark:border dark:border-slate-700/70 space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('colApt')}
                </label>
                <input
                  type="text"
                  required
                  value={numero}
                  onChange={(e) => applyLotSelection(e.target.value)}
                  placeholder={numeroPlaceholder}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('colFloor')} (1–6)
                </label>
                <select
                  value={etage}
                  onChange={(e) => setEtage(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
                >
                  {['1', '2', '3', '4', '5', '6'].map((fl) => (
                    <option key={fl} value={fl}>
                      {t('floor')} {fl}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {(() => {
              const detectedBloc = detectBlocFromNumero(numero, blocRanges);
              const detectedRange = detectedBloc
                ? blocRanges.find((r) => r.bloc === detectedBloc) ?? null
                : null;
              return (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {t('colBloc')}
                    </span>
                    <span
                      className={`text-xs font-medium ${
                        rangeHint.tone === 'ok'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : rangeHint.tone === 'warn'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {rangeHint.text}
                    </span>
                  </div>
                  {detectedBloc ? (
                    <div className="min-h-[42px] px-3.5 rounded-xl bg-emerald-50/90 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-between gap-2 text-xs font-semibold text-[#16324F] dark:text-emerald-200">
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span>
                          {t('colBloc')} {detectedBloc}
                        </span>
                      </span>
                      <span className="text-emerald-700 dark:text-emerald-300 font-medium">
                        {t('autoBlocLocked')}
                        {detectedRange && detectedRange.count > 0
                          ? ` · ${detectedRange.start}–${detectedRange.end}`
                          : ''}
                      </span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-900/70 rounded-xl">
                      {(['A', 'B', 'C'] as const).map((b) => {
                        const active = bloc === b;
                        return (
                          <button
                            key={b}
                            type="button"
                            onClick={() => {
                              setBloc(b);
                              setBlocAuto(false);
                            }}
                            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1.5 ${
                              active
                                ? 'bg-[#16324F] dark:bg-blue-600 text-white shadow-sm'
                                : 'text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white/60 dark:hover:bg-slate-800'
                            }`}
                          >
                            {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                            <span>{t('colBloc')} {b}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('colOwner')}
              </label>
              <input
                type="text"
                value={occupantNom}
                onChange={(e) => setOccupantNom(e.target.value)}
                placeholder={t('colOwner')}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('colPhone')}
              </label>
              <input
                type="tel"
                value={telephone}
                onChange={(e) => setTelephone(e.target.value)}
                placeholder="05 / 06 / 07..."
                className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
              />
            </div>
          </div>

          {partialOwnerWarning && !existingAttributed && (
            <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
              {t('ownerAndPhoneNeededHint')}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('markerSubmeter')}
              </label>
              <input
                type="text"
                value={sousCompteurSerie}
                onChange={(e) => setSousCompteurSerie(e.target.value)}
                placeholder="402918"
                className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {t('colOcc')}
              </span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                {(
                  [
                    { key: 'occupe', label: t('occupied') },
                    { key: 'non_occupe', label: t('empty') },
                  ] as const
                ).map((item) => {
                  const active = statutOccupation === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setStatutOccupation(item.key);
                        if (item.key === 'occupe') {
                          setPoids(100);
                        } else if (statutOccupation === 'occupe') {
                          setPoids(0);
                        }
                      }}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-slate-950 text-[#16324F] dark:text-white shadow-sm'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {statutOccupation === 'non_occupe' && (
            <div className="p-3.5 rounded-2xl bg-amber-50/75 dark:bg-amber-950/35 border border-amber-200/80 dark:border-amber-800/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-950 dark:text-amber-200">
                  {t('vacantCommonRateLabel')}
                </span>
                <span className="text-xs font-bold font-mono-tabular text-amber-900 dark:text-amber-300">
                  {poids}%
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1.5 p-1 bg-white/80 dark:bg-slate-900/80 rounded-xl border border-amber-200/60 dark:border-amber-800/50">
                {([0, 25, 50, 75, 100] as const).map((tier) => {
                  const active = poids === tier;
                  return (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setPoids(tier)}
                      className={`min-h-[34px] rounded-lg text-xs font-bold font-mono-tabular transition-all cursor-pointer ${
                        active
                          ? 'bg-[#16324F] dark:bg-blue-600 text-white shadow-sm'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-amber-100/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      {tier}%
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-amber-900/80 dark:text-amber-200/80">
                {t('vacantCommonRateHint')}
              </p>
            </div>
          )}

          {duplicateMeterLot && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {t('duplicateMeterWarn')
                  .replace('{num}', duplicateMeterLot.numero)
                  .replace('{bloc}', duplicateMeterLot.bloc)}
              </span>
            </div>
          )}
        </div>

        {/* Pied de page fixe */}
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
            disabled={saving || existingAttributed || Boolean(duplicateMeterLot)}
            className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-sm font-semibold shadow-sm hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            {saving ? t('saving') : t('save')}
          </button>
        </div>
      </form>
    </div>
  );
}
