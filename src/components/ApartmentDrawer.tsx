import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  KeyRound,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import {
  Apartment,
  ApartmentQuarterReadingItem,
  AppUser,
  BillingOverviewResponse,
  OccupationStatut,
  ProfilePermissions,
} from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { getDelegateBlocForRole } from '../lib/permissions';
import {
  BlocRange,
  detectBlocFromNumero,
  suggestFloorFromNumero,
} from '../lib/residence';

interface ApartmentDrawerProps {
  apartment: Apartment | null;
  apartmentsList?: Apartment[];
  billingOverview?: BillingOverviewResponse | null;
  currentUser: AppUser;
  myPermissions?: ProfilePermissions;
  authCred: AuthCredential;
  totalLots: number;
  blocRanges: BlocRange[];
  onClose: () => void;
  onSelectApartment?: (apt: Apartment) => void;
  onUpdated: () => Promise<void>;
  onOpenBillingDetails?: (reading: ApartmentQuarterReadingItem | null) => void;
  onOpenOwnPasswordModal?: () => void;
}

export function ApartmentDrawer({
  apartment,
  apartmentsList = [],
  billingOverview,
  currentUser,
  myPermissions,
  authCred,
  totalLots,
  blocRanges,
  onClose,
  onSelectApartment,
  onUpdated,
  onOpenBillingDetails,
  onOpenOwnPasswordModal,
}: ApartmentDrawerProps) {
  const { t, isRtl, trRole } = useI18n();
  const [bloc, setBloc] = useState<'A' | 'B' | 'C'>('A');
  const [numero, setNumero] = useState('');
  const [etage, setEtage] = useState('1');
  const [blocAutoDetected, setBlocAutoDetected] = useState(false);
  const [occupantNom, setOccupantNom] = useState('');
  const [telephone, setTelephone] = useState('');
  const [sousCompteurSerie, setSousCompteurSerie] = useState('');
  const [coefficient, setCoefficient] = useState('1.0000');
  const [peutSaisirIndex, setPeutSaisirIndex] = useState(false);

  const [statutOccupation, setStatutOccupation] =
    useState<OccupationStatut>('occupe');
  const [poids, setPoids] = useState<0 | 25 | 50 | 75 | 100>(100);

  const [indexDepartInput, setIndexDepartInput] = useState('');
  const [contestationMotif, setContestationMotif] = useState('');
  const [showContestForm, setShowContestForm] = useState(false);

  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentCompte, setPaymentCompte] = useState<'electricite' | 'appels_fonds'>('electricite');
  const [paymentMontant, setPaymentMontant] = useState('');
  const [paymentRef, setPaymentRef] = useState('');

  const [showStartingBalForm, setShowStartingBalForm] = useState(false);
  const [elecDepartSign, setElecDepartSign] = useState<'dette' | 'avance'>('dette');
  const [elecDepartAmt, setElecDepartAmt] = useState('0');
  const [fondsDepartSign, setFondsDepartSign] = useState<'dette' | 'avance'>('dette');
  const [fondsDepartAmt, setFondsDepartAmt] = useState('0');

  const [quarterNewIndex, setQuarterNewIndex] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const lotQuarterReading: ApartmentQuarterReadingItem | null = apartment
    ? billingOverview?.readings.find((r) => r.apartmentId === apartment.id) ??
      (billingOverview?.ownReading?.apartmentId === apartment.id
        ? billingOverview.ownReading
        : null)
    : null;

  useEffect(() => {
    if (!apartment) return;
    setBloc(apartment.bloc);
    setNumero(apartment.numero);
    setBlocAutoDetected(false);
    setEtage(['1', '2', '3', '4', '5', '6'].includes(apartment.etage) ? apartment.etage : '1');
    setOccupantNom(apartment.occupantNom);
    setTelephone(apartment.telephone);
    setSousCompteurSerie(apartment.sousCompteurSerie);
    setCoefficient(apartment.coefficient);
    setPeutSaisirIndex(apartment.peutSaisirIndex);
    setStatutOccupation(apartment.statutOccupation);
    const validPoids: 0 | 25 | 50 | 75 | 100 =
      apartment.poids === 0 ||
      apartment.poids === 25 ||
      apartment.poids === 50 ||
      apartment.poids === 75 ||
      apartment.poids === 100
        ? apartment.poids
        : 100;
    setPoids(apartment.statutOccupation === 'occupe' ? 100 : validPoids);
    setIndexDepartInput(apartment.indexDepart || '');
    setQuarterNewIndex(lotQuarterReading?.nouveauIndex ?? '');
    setContestationMotif('');
    setShowContestForm(false);
    setShowPaymentForm(false);
    setPaymentCompte('electricite');
    setPaymentMontant('');
    setPaymentRef('');
    setShowStartingBalForm(false);
    const eDep = Number(apartment.soldeDepartElectricite ?? '0');
    setElecDepartSign(eDep > 0 ? 'avance' : 'dette');
    setElecDepartAmt(
      eDep === 0 ? '0' : Math.abs(eDep).toFixed(2).replace(/\.00$/, '')
    );
    const fDep = Number(apartment.soldeDepartAppelsFonds ?? '0');
    setFondsDepartSign(fDep > 0 ? 'avance' : 'dette');
    setFondsDepartAmt(
      fDep === 0 ? '0' : Math.abs(fDep).toFixed(2).replace(/\.00$/, '')
    );
    setConfirmDelete(false);
    setError(null);
    setSuccessMsg(null);
  }, [apartment, lotQuarterReading?.nouveauIndex]);

  const isOpen = Boolean(apartment);
  useEffect(() => {
    if (!isOpen) {
      dragOffsetRef.current = { x: 0, y: 0 };
      if (panelRef.current) {
        panelRef.current.style.transform = '';
      }
    }
  }, [isOpen]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || window.innerWidth < 640) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, select, textarea')) return;
    const panel = panelRef.current;
    if (!panel) return;
    e.preventDefault();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const originX = dragOffsetRef.current.x;
    const originY = dragOffsetRef.current.y;
    const rect = panel.getBoundingClientRect();
    const minDx = Math.min(0, -rect.left + 16);
    const maxDx = Math.max(0, window.innerWidth - rect.right - 16);
    const minDy = Math.min(0, -rect.top + 16);
    const maxDy = Math.max(0, window.innerHeight - rect.bottom - 16);

    const onMove = (ev: PointerEvent) => {
      const dx = Math.max(minDx, Math.min(maxDx, ev.clientX - startClientX));
      const dy = Math.max(minDy, Math.min(maxDy, ev.clientY - startClientY));
      const nextX = originX + dx;
      const nextY = originY + dy;
      dragOffsetRef.current = { x: nextX, y: nextY };
      panel.style.transform = `translate3d(${nextX}px, ${nextY}px, 0)`;
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleNumeroChange = (nextVal: string) => {
    setNumero(nextVal);
    const detected = detectBlocFromNumero(nextVal, blocRanges);
    if (detected) {
      setBloc(detected);
      setBlocAutoDetected(true);
      const suggestedFloor = suggestFloorFromNumero(nextVal, blocRanges);
      if (suggestedFloor) setEtage(suggestedFloor);
    } else {
      setBlocAutoDetected(false);
    }
  };

  if (!apartment) return null;

  const delegateBloc = getDelegateBlocForRole(currentUser.role);
  const inDelegateScope = !delegateBloc || delegateBloc === apartment.bloc;

  const canEditFiches =
    inDelegateScope &&
    (myPermissions
      ? myPermissions.canEditApartments
      : currentUser.role === 'super_admin' || currentUser.role === 'admin');
  const canManageOcc =
    inDelegateScope &&
    (myPermissions
      ? myPermissions.canManageOccupation
      : currentUser.role === 'super_admin' ||
        currentUser.role === 'admin' ||
        currentUser.role === 'controleur');
  const canValIdx =
    inDelegateScope &&
    (myPermissions
      ? myPermissions.canValidateIndex
      : currentUser.role === 'super_admin' ||
        currentUser.role === 'admin' ||
        currentUser.role === 'controleur');

  const canCollectPayments = myPermissions
    ? myPermissions.canCollectPayments
    : currentUser.role === 'super_admin' || currentUser.role === 'tresorier';
  const canCollectOnThisApt =
    canCollectPayments &&
    (currentUser.role === 'super_admin' || currentUser.apartmentId !== apartment.id);

  const canEditStatus = canManageOcc && currentUser.apartmentId !== apartment.id;
  const canValidateInitial =
    canValIdx &&
    (apartment.departStatut === 'attente_admin2' ||
      apartment.departStatut === 'conteste') &&
    apartment.departSaisiParUid !== currentUser.uid &&
    (currentUser.apartmentId !== apartment.id ||
      currentUser.role === 'controleur');
  const isLinkedOccupant = currentUser.apartmentId === apartment.id;

  const canEditStartingBal =
    (currentUser.role === 'super_admin' ||
      Boolean(myPermissions?.canManageExpenses) ||
      Boolean(myPermissions?.canCollectPayments)) &&
    (currentUser.role === 'super_admin' || currentUser.apartmentId !== apartment.id);

  const activeBillingQuarter = billingOverview?.activeQuarter ?? null;
  const canEditQuarterReading =
    Boolean(activeBillingQuarter && activeBillingQuarter.statut === 'ouvert') &&
    (currentUser.role === 'super_admin' ||
      (inDelegateScope &&
        (Boolean(myPermissions?.canEditApartments) ||
          Boolean(myPermissions?.canValidateIndex))) ||
      (isLinkedOccupant && apartment.peutSaisirIndex));

  const validAptPoids: 0 | 25 | 50 | 75 | 100 =
    apartment.poids === 0 ||
    apartment.poids === 25 ||
    apartment.poids === 50 ||
    apartment.poids === 75 ||
    apartment.poids === 100
      ? apartment.poids
      : 100;

  const cleanNumVal = numero.trim().toLowerCase();
  const dupNumeroLot =
    canEditFiches && cleanNumVal
      ? apartmentsList.find(
          (a) =>
            a.id !== apartment.id &&
            a.numero.trim().toLowerCase() === cleanNumVal
        ) || null
      : null;

  const cleanMeterVal = sousCompteurSerie.trim().toLowerCase();
  const dupMeterLot =
    canEditFiches && cleanMeterVal
      ? apartmentsList.find(
          (a) =>
            a.id !== apartment.id &&
            a.sousCompteurSerie.trim().toLowerCase() === cleanMeterVal
        ) || null
      : null;

  const buildSignedStartingBalance = (
    sign: 'dette' | 'avance',
    raw: string
  ) => {
    const cleaned = raw.trim().replace(',', '.').replace(/^[+-]/, '') || '0';
    if (Number(cleaned) === 0) return '0';
    return sign === 'dette' ? `-${cleaned}` : cleaned;
  };

  const normalizedInitialFloor = ['1', '2', '3', '4', '5', '6'].includes(
    apartment.etage
  )
    ? apartment.etage
    : '1';

  const metadataDirty =
    canEditFiches &&
    (bloc !== apartment.bloc ||
      numero.trim().toUpperCase() !== apartment.numero.trim().toUpperCase() ||
      etage !== normalizedInitialFloor ||
      occupantNom.trim() !== apartment.occupantNom.trim() ||
      telephone.trim() !== apartment.telephone.trim() ||
      sousCompteurSerie.trim() !== apartment.sousCompteurSerie.trim() ||
      coefficient.trim() !== apartment.coefficient.trim() ||
      peutSaisirIndex !== apartment.peutSaisirIndex);

  const occupationDirty =
    canEditStatus &&
    (statutOccupation !== apartment.statutOccupation ||
      (statutOccupation === 'non_occupe' && poids !== validAptPoids));

  const nextElecDepartStr = buildSignedStartingBalance(
    elecDepartSign,
    elecDepartAmt
  );
  const nextFondsDepartStr = buildSignedStartingBalance(
    fondsDepartSign,
    fondsDepartAmt
  );
  const prevElecDepartNum = Number(apartment.soldeDepartElectricite ?? '0');
  const prevFondsDepartNum = Number(apartment.soldeDepartAppelsFonds ?? '0');
  const nextElecDepartNum = Number(nextElecDepartStr);
  const nextFondsDepartNum = Number(nextFondsDepartStr);

  const startingBalDirty =
    canEditStartingBal &&
    (!Number.isFinite(nextElecDepartNum) ||
      !Number.isFinite(nextFondsDepartNum) ||
      nextElecDepartNum !== prevElecDepartNum ||
      nextFondsDepartNum !== prevFondsDepartNum);

  const initialIndexDirty =
    currentUser.role === 'super_admin' &&
    indexDepartInput.trim() !== '' &&
    indexDepartInput.trim() !== (apartment.indexDepart ?? '').trim();

  const quarterReadingDirty =
    canEditQuarterReading &&
    activeBillingQuarter !== null &&
    quarterNewIndex.trim() !== '' &&
    quarterNewIndex.trim() !== (lotQuarterReading?.nouveauIndex ?? '').trim();

  const canSaveAnySection =
    canEditFiches ||
    canEditStatus ||
    canEditStartingBal ||
    canEditQuarterReading ||
    currentUser.role === 'super_admin';

  const hasPendingChanges =
    metadataDirty ||
    occupationDirty ||
    startingBalDirty ||
    initialIndexDirty ||
    quarterReadingDirty;

  const handleSaveAll = async () => {
    if (dupNumeroLot) {
      setError(
        t('duplicateAptNumWarn')
          .replace('{num}', dupNumeroLot.numero)
          .replace('{bloc}', dupNumeroLot.bloc)
      );
      return;
    }
    if (dupMeterLot) {
      setError(
        t('duplicateMeterWarn')
          .replace('{num}', dupMeterLot.numero)
          .replace('{bloc}', dupMeterLot.bloc)
      );
      return;
    }
    if (!hasPendingChanges) {
      onClose();
      return;
    }

    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    let anySaved = false;

    try {
      if (metadataDirty) {
        await apiRequest(authCred, `/api/apartments/${apartment.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            bloc,
            numero,
            etage,
            occupantNom,
            telephone,
            sousCompteurSerie,
            coefficient,
            peutSaisirIndex,
          }),
        });
        anySaved = true;
      }

      if (occupationDirty) {
        await apiRequest(
          authCred,
          `/api/apartments/${apartment.id}/occupation`,
          {
            method: 'POST',
            body: JSON.stringify({
              statutOccupation,
              poids: statutOccupation === 'occupe' ? 100 : poids,
            }),
          }
        );
        anySaved = true;
      }

      if (startingBalDirty) {
        await apiRequest(
          authCred,
          `/api/apartments/${apartment.id}/starting-balances`,
          {
            method: 'POST',
            body: JSON.stringify({
              soldeDepartElectricite: nextElecDepartStr,
              soldeDepartAppelsFonds: nextFondsDepartStr,
            }),
          }
        );
        setShowStartingBalForm(false);
        anySaved = true;
      }

      if (initialIndexDirty) {
        await apiRequest(
          authCred,
          `/api/apartments/${apartment.id}/initial-index`,
          {
            method: 'POST',
            body: JSON.stringify({ indexDepart: indexDepartInput }),
          }
        );
        anySaved = true;
      }

      if (quarterReadingDirty && activeBillingQuarter) {
        await apiRequest(
          authCred,
          `/api/billing/quarters/${activeBillingQuarter.id}/readings`,
          {
            method: 'POST',
            body: JSON.stringify({
              apartmentId: apartment.id,
              nouveauIndex: quarterNewIndex,
            }),
          }
        );
        anySaved = true;
      }

      await onUpdated();
      onClose();
    } catch (err: unknown) {
      if (anySaved) {
        try {
          await onUpdated();
        } catch {
          // ignore refresh error when reporting primary save error
        }
      }
      setError(err instanceof Error ? err.message : 'Erreur de sauvegarde.');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, `/api/apartments/${apartment.id}/payment`, {
        method: 'POST',
        body: JSON.stringify({
          compte: paymentCompte,
          montant: paymentMontant,
          referenceRecu: paymentRef,
        }),
      });
      setPaymentMontant('');
      setPaymentRef('');
      setShowPaymentForm(false);
      await onUpdated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Encaissement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleValidateInitialIndex = async () => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        authCred,
        `/api/apartments/${apartment.id}/validate-initial-index`,
        { method: 'POST' }
      );
      await onUpdated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Validation impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleOccupantDecision = async (decision: 'confirme' | 'conteste') => {
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(
        authCred,
        `/api/apartments/${apartment.id}/respond-initial-index`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            motif: contestationMotif,
          }),
        }
      );
      await onUpdated();
      setShowContestForm(false);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteLot = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, `/api/apartments/${apartment.id}`, {
        method: 'DELETE',
      });
      await onUpdated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setSaving(false);
    }
  };

  const departStatusLabels: Record<Apartment['departStatut'], string> = {
    a_saisir: t('departStatusToEnter'),
    attente_admin2: t('departStatusWait2nd'),
    attente_occupant: t('departStatusWaitOcc'),
    confirme: t('departStatusConfirmed'),
    conteste: t('departStatusDisputed'),
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50 dark:bg-black/70 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={`${t('aptDetailsAria')} ${apartment.numero}`}
    >
      <div
        ref={panelRef}
        className="w-full max-w-full sm:max-w-xl"
      >
        <div className="w-full bg-white dark:bg-slate-900 dark:border dark:border-slate-800 h-[90dvh] sm:h-auto sm:max-h-[90dvh] rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-elevated-modal animate-panel-enter">
          {/* En-tête de la fiche */}
          <div
            onPointerDown={handleHeaderPointerDown}
            className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-6 pt-2.5 pb-4 sm:py-5 text-white shadow-md shrink-0 sm:cursor-grab active:sm:cursor-grabbing sm:select-none"
          >
          <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2.5" />
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-200 font-medium truncate">
                {t('lotLabel')} {apartment.lotOrder}/{totalLots} · {t('colBloc')}{' '}
                {apartment.bloc} · {t('floor')} {apartment.etage || '—'}
                {apartment.occupantNom ? ` · ${apartment.occupantNom}` : ''}
                {apartment.assignedUserRole &&
                apartment.assignedUserRole !== 'occupant'
                  ? ` · ${trRole(apartment.assignedUserRole)}`
                  : ''}
              </p>
              <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-white mt-0.5 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-300 shrink-0" />
                <span className="font-mono-tabular truncate">
                  {t('apptPrefix')} N° {apartment.numero}
                </span>
              </h2>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onSelectApartment && apartmentsList.length > 1 && (() => {
                const idx = apartmentsList.findIndex((a) => a.id === apartment.id);
                const prevApt = idx > 0 ? apartmentsList[idx - 1] : null;
                const nextApt =
                  idx >= 0 && idx + 1 < apartmentsList.length
                    ? apartmentsList[idx + 1]
                    : null;
                return (
                  <>
                    <button
                      type="button"
                      disabled={!prevApt}
                      onClick={() => prevApt && onSelectApartment(prevApt)}
                      aria-label={t('prevLotAria')}
                      className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors cursor-pointer"
                    >
                      {isRtl ? (
                        <ChevronRight className="w-5 h-5" />
                      ) : (
                        <ChevronLeft className="w-5 h-5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={!nextApt}
                      onClick={() => nextApt && onSelectApartment(nextApt)}
                      aria-label={t('nextLotAria')}
                      className="min-h-[40px] min-w-[36px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 disabled:opacity-30 transition-colors cursor-pointer"
                    >
                      {isRtl ? (
                        <ChevronLeft className="w-5 h-5" />
                      ) : (
                        <ChevronRight className="w-5 h-5" />
                      )}
                    </button>
                  </>
                );
              })()}
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-6 py-4 sm:py-6 space-y-5 bg-white dark:bg-slate-900">
          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-red-50 dark:bg-rose-950/45 border border-red-200 dark:border-rose-800/70 text-red-800 dark:text-rose-200 text-sm shadow-control"
            >
              {error}
            </div>
          )}
          {successMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/45 border border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200 text-sm shadow-control">
              {successMsg}
            </div>
          )}

          {/* Synthèse financière et état liste */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/75 dark:border dark:border-slate-700/70 shadow-control space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {t('situationList')}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                  apartment.couleurListe === 'vert'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-rose-400'
                }`}
              >
                {apartment.couleurListe === 'vert' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                {apartment.couleurListe === 'vert'
                  ? t('upToDateGreen')
                  : t('lateRed')}
              </span>
            </div>

            {apartment.soldeElectricite !== null ? (
              <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200/80 dark:border-slate-700/80">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('elecBalance')}</p>
                  <p
                    className={`text-base sm:text-lg font-extrabold font-mono-tabular mt-0.5 ${
                      Number(apartment.soldeElectricite) < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : Number(apartment.soldeElectricite) > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#0F2942] dark:text-slate-100'
                    }`}
                  >
                    {apartment.soldeElectricite} {t('currencyDa')}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                    {t('startingShort')} : {apartment.soldeDepartElectricite ?? '0.00'} {t('currencyDa')}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">{t('fundsBalance')}</p>
                  <p
                    className={`text-base sm:text-lg font-extrabold font-mono-tabular mt-0.5 ${
                      Number(apartment.soldeAppelsFonds) < 0
                        ? 'text-rose-700 dark:text-rose-400'
                        : Number(apartment.soldeAppelsFonds) > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-[#0F2942] dark:text-slate-100'
                    }`}
                  >
                    {apartment.soldeAppelsFonds} {t('currencyDa')}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono-tabular">
                    {t('startingShort')} : {apartment.soldeDepartAppelsFonds ?? '0.00'} {t('currencyDa')}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400 font-medium pt-2.5 border-t border-slate-200/80 dark:border-slate-700/80">
                {t('privateNotice')}
              </p>
            )}

            {canEditStartingBal && (
              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700/80">
                {!showStartingBalForm ? (
                  <button
                    type="button"
                    onClick={() => setShowStartingBalForm(true)}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#16324F] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    {t('editStartingBalancesBtn')}
                  </button>
                ) : (
                  <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-control space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#16324F] dark:text-slate-100">
                        {t('lotStartingBalancesTitle')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowStartingBalForm(false)}
                        className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        {t('close')}
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            {t('startElecDa')}
                          </span>
                          <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                            <button
                              type="button"
                              onClick={() => setElecDepartSign('dette')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                                elecDepartSign === 'dette'
                                  ? 'bg-rose-700 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {t('debtMinus')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setElecDepartSign('avance')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                                elecDepartSign === 'avance'
                                  ? 'bg-emerald-700 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {t('advancePlus')}
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={elecDepartAmt}
                          onChange={(e) => setElecDepartAmt(e.target.value)}
                          placeholder="0"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-sm text-slate-900 dark:text-slate-100 font-mono-tabular focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            {t('startFundsDa')}
                          </span>
                          <div className="inline-flex p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                            <button
                              type="button"
                              onClick={() => setFondsDepartSign('dette')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                                fondsDepartSign === 'dette'
                                  ? 'bg-rose-700 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {t('debtMinus')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setFondsDepartSign('avance')}
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                                fondsDepartSign === 'avance'
                                  ? 'bg-emerald-700 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {t('advancePlus')}
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={fondsDepartAmt}
                          onChange={(e) => setFondsDepartAmt(e.target.value)}
                          placeholder="0"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-sm text-slate-900 dark:text-slate-100 font-mono-tabular focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {canCollectPayments && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-700/80">
                {!canCollectOnThisApt ? (
                  <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{t('antiFraudCash')}</span>
                  </div>
                ) : !showPaymentForm ? (
                  <button
                    type="button"
                    onClick={() => setShowPaymentForm(true)}
                    className="w-full min-h-[44px] px-4 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold shadow-sm hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>{t('recordCashPaymentBtn')}</span>
                  </button>
                ) : (
                  <form
                    onSubmit={handleRecordPayment}
                    className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-control space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#16324F] dark:text-slate-100">
                        {t('newCashPaymentTitle')}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPaymentForm(false)}
                        className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        {t('close')}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                      {(
                        [
                          { key: 'electricite', label: t('electricity') },
                          { key: 'appels_fonds', label: t('fundsCall') },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setPaymentCompte(opt.key)}
                          className={`min-h-[36px] px-2.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            paymentCompte === opt.key
                              ? 'bg-[#16324F] dark:bg-blue-600 text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                            {t('amountDa')}
                          </label>
                          {(() => {
                            const rawBal =
                              paymentCompte === 'electricite'
                                ? apartment.soldeElectricite
                                : apartment.soldeAppelsFonds;
                            const numBal = rawBal !== null ? Number(rawBal) : 0;
                            if (Number.isFinite(numBal) && numBal < 0) {
                              const due = Math.abs(numBal).toFixed(2).replace(/\.00$/, '');
                              return (
                                <button
                                  type="button"
                                  onClick={() => setPaymentMontant(due)}
                                  className="text-[11px] font-semibold text-[#16324F] dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  {t('settleDue')} ({due})
                                </button>
                              );
                            }
                            return null;
                          })()}
                        </div>
                        <input
                          type="text"
                          inputMode="decimal"
                          required
                          value={paymentMontant}
                          onChange={(e) => setPaymentMontant(e.target.value)}
                          placeholder="5000"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                          {t('receiptOpt')}
                        </label>
                        <input
                          type="text"
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          placeholder="REC-104"
                          className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                        />
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full min-h-[42px] px-4 rounded-xl bg-emerald-700 dark:bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {t('confirmCashPaymentBtn')}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>

          {/* Relevé & Facture trimestrielle du lot + bouton Détails */}
          {activeBillingQuarter && lotQuarterReading && (
            <div className="p-4 rounded-2xl bg-sky-50/60 dark:bg-sky-950/35 border border-sky-200/80 dark:border-sky-800/60 shadow-control space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-bold text-[#16324F] dark:text-sky-200">
                    {t('quarterLotCardTitle')} · {t('quarterPrefix')}
                    {activeBillingQuarter.trimestre} {activeBillingQuarter.annee}
                  </h3>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono-tabular mt-0.5">
                    {t('unitPriceShort')} : {activeBillingQuarter.prixUnitaireDa}{' '}
                    {t('currencyDa')}/kWh
                  </p>
                </div>

                {onOpenBillingDetails && (
                  <button
                    type="button"
                    onClick={() => onOpenBillingDetails(lotQuarterReading)}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold hover:bg-blue-800 dark:hover:bg-blue-500 cursor-pointer shrink-0"
                  >
                    <Calculator className="w-3.5 h-3.5" />
                    <span>{t('detailsBtn')}</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200/70 dark:border-slate-700/70">
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {t('prevIndexAutoLabel')}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#16324F] dark:text-slate-100">
                    {lotQuarterReading.ancienIndex} kWh
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {t('newIndex')}
                  </span>
                  <span className="font-mono-tabular font-bold text-[#16324F] dark:text-slate-100">
                    {lotQuarterReading.nouveauIndex
                      ? `${lotQuarterReading.nouveauIndex} kWh`
                      : t('notEntered')}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {t('personalConsoLabel')}
                  </span>
                  <span className="font-mono-tabular font-semibold text-emerald-700 dark:text-emerald-400">
                    {lotQuarterReading.consoKwh} kWh ({lotQuarterReading.montantConso}{' '}
                    {t('currencyDa')})
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                    {t('commonsShareLotLabel')}
                  </span>
                  <span className="font-mono-tabular font-semibold text-slate-700 dark:text-slate-200">
                    {lotQuarterReading.partageCommuns
                      ? `${lotQuarterReading.montantCommuns} ${t('currencyDa')}${
                          lotQuarterReading.statutOccupation === 'non_occupe' &&
                          lotQuarterReading.partCommunsPoids < 100
                            ? ` (${lotQuarterReading.partCommunsPoids}%)`
                            : ''
                        }`
                      : t('exemptVacantZeroPct')}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-sm font-bold text-[#16324F] dark:text-slate-100 px-1">
                <span>{t('quarterBillTotalLabel')}</span>
                <span className="font-mono-tabular">
                  {lotQuarterReading.montantTotal} {t('currencyDa')}
                </span>
              </div>

              {canEditQuarterReading && (
                <div className="pt-1">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {t('newIndex')}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={quarterNewIndex}
                    onChange={(e) => setQuarterNewIndex(e.target.value)}
                    placeholder={t('enterNewIndexPlaceholder')}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                  />
                </div>
              )}
            </div>
          )}

          {/* Fiche de mise à jour de l'appartement */}
          {canEditFiches && (
            <div className="space-y-4 pt-5 border-t border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#16324F] dark:text-slate-100">
                  {t('lotInfoTitle')}
                </h3>
                {blocAutoDetected && (
                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    {t('colBloc')} {bloc} {t('autoDetectedBloc')}
                  </span>
                )}
              </div>

              <div className="p-4 rounded-2xl bg-slate-50/90 dark:bg-slate-800/75 dark:border dark:border-slate-700/70 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t('colApt')}
                    </label>
                    <input
                      type="text"
                      value={numero}
                      onChange={(e) => handleNumeroChange(e.target.value)}
                      required
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20 transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t('floor1to6')}
                    </label>
                    <select
                      value={etage}
                      onChange={(e) => setEtage(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20 transition-all"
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
                  const activeRange = blocRanges.find(
                    (r) => r.bloc === (detectedBloc ?? bloc)
                  );
                  return (
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {t('colBloc')}
                        </span>
                        {activeRange && activeRange.count > 0 && (
                          <span className="text-xs text-slate-600 dark:text-slate-400">
                            {t('rangeLabel')} {t('colBloc')}{' '}
                            {detectedBloc ?? bloc} : N° {activeRange.start}{' '}
                            {t('toWord')} {activeRange.end}
                          </span>
                        )}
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
                                  setBlocAutoDetected(false);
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
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('colOwner')}
                  </label>
                  <input
                    type="text"
                    value={occupantNom}
                    onChange={(e) => setOccupantNom(e.target.value)}
                    placeholder={t('ownerNamePlaceholder')}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('colPhone')}
                  </label>
                  <input
                    type="tel"
                    value={telephone}
                    onChange={(e) => setTelephone(e.target.value)}
                    placeholder="05 / 06 / 07..."
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20 transition-all"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('markerSubmeter')}
                  </label>
                  <input
                    type="text"
                    value={sousCompteurSerie}
                    onChange={(e) => setSousCompteurSerie(e.target.value)}
                    placeholder="402918"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    {t('coefficient')}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={coefficient}
                    onChange={(e) => setCoefficient(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20 transition-all"
                  />
                </div>
              </div>

              {currentUser.role === 'super_admin' && (
                <label className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/75 cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors">
                  <input
                    type="checkbox"
                    checked={peutSaisirIndex}
                    onChange={(e) => setPeutSaisirIndex(e.target.checked)}
                    className="w-5 h-5 rounded border-slate-300 dark:border-slate-600 accent-[#16324F] dark:accent-blue-500"
                  />
                  <span className="text-sm text-slate-700 dark:text-slate-200">
                    {t('allowResidentIndex')}
                  </span>
                </label>
              )}

              {(() => {
                const partialOwner = Boolean(
                  (occupantNom.trim() && !telephone.trim()) ||
                    (!occupantNom.trim() && telephone.trim())
                );
                return (
                  <>
                    {partialOwner && (
                      <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                        {t('ownerAndPhoneNeededHint')}
                      </p>
                    )}
                    {dupNumeroLot && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-2"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {t('duplicateAptNumWarn')
                            .replace('{num}', dupNumeroLot.numero)
                            .replace('{bloc}', dupNumeroLot.bloc)}
                        </span>
                      </div>
                    )}
                    {dupMeterLot && (
                      <div
                        role="alert"
                        className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-xs flex items-start gap-2"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          {t('duplicateMeterWarn')
                            .replace('{num}', dupMeterLot.numero)
                            .replace('{bloc}', dupMeterLot.bloc)}
                        </span>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}

          {/* Statut Occupé / Vide + Taux parties communes si Vide */}
          {canManageOcc && (
            <div className="space-y-3.5 pt-5 border-t border-slate-200/80 dark:border-slate-800">
              <h3 className="text-sm font-bold text-[#16324F] dark:text-slate-100">
                {t('occSectionTitle')}
              </h3>

              {!canEditStatus ? (
                <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs shadow-control">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{t('antiFraudOcc')}</span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
                    {(
                      [
                        { key: 'occupe', label: t('occupied') },
                        { key: 'non_occupe', label: t('empty') },
                      ] as const
                    ).map((opt) => {
                      const active = statutOccupation === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setStatutOccupation(opt.key);
                            if (opt.key === 'occupe') {
                              setPoids(100);
                            } else if (statutOccupation === 'occupe') {
                              setPoids(
                                apartment.statutOccupation === 'non_occupe'
                                  ? validAptPoids
                                  : 0
                              );
                            }
                          }}
                          className={`min-h-[40px] px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                            active
                              ? 'bg-[#16324F] dark:bg-blue-600 text-white shadow-sm'
                              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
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
                              className={`min-h-[36px] rounded-lg text-xs font-bold font-mono-tabular transition-all cursor-pointer ${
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
                </>
              )}
            </div>
          )}

          {/* Index de départ du marqueur */}
          <div className="space-y-3.5 pt-5 border-t border-slate-200/80 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#16324F] dark:text-slate-100">
                {t('markerStartIndexTitle')}
              </h3>
              <span className="text-xs text-slate-600 dark:text-slate-400">
                {departStatusLabels[apartment.departStatut]}
              </span>
            </div>

            <div className="flex items-baseline justify-between p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/75 text-sm">
              <span className="text-slate-600 dark:text-slate-400">{t('savedValue')}</span>
              <span className="font-mono-tabular font-bold text-[#16324F] dark:text-slate-100">
                {apartment.indexDepart ? `${apartment.indexDepart} kWh` : t('notEntered')}
              </span>
            </div>

            {apartment.departContestationMotif && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs">
                {t('contestReason')} {apartment.departContestationMotif}
              </div>
            )}

            {currentUser.role === 'super_admin' && (
              <div>
                <input
                  type="text"
                  inputMode="decimal"
                  value={indexDepartInput}
                  onChange={(e) => setIndexDepartInput(e.target.value)}
                  placeholder="1425.5"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20 transition-all"
                />
              </div>
            )}

            {canValidateInitial && (
              <button
                type="button"
                onClick={handleValidateInitialIndex}
                disabled={saving}
                className="w-full min-h-[44px] px-4 rounded-xl bg-emerald-700 dark:bg-emerald-600 text-white text-sm font-semibold shadow-md shadow-emerald-900/15 hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {t('validate2ndCheck')}
              </button>
            )}

            {isLinkedOccupant &&
              apartment.departStatut === 'attente_occupant' && (
                <div className="space-y-3 pt-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleOccupantDecision('confirme')}
                      disabled={saving}
                      className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-700 dark:bg-emerald-600 text-white text-sm font-semibold shadow-sm hover:bg-emerald-800 dark:hover:bg-emerald-500 cursor-pointer"
                    >
                      {t('confirmMyIndex')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowContestForm((prev) => !prev)}
                      className="min-h-[44px] px-4 rounded-xl border border-red-300 dark:border-rose-700 text-red-700 dark:text-rose-300 text-sm font-semibold hover:bg-red-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      {t('contest')}
                    </button>
                  </div>

                  {showContestForm && (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={contestationMotif}
                        onChange={(e) => setContestationMotif(e.target.value)}
                        placeholder={t('contestPlaceholder')}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
                      />
                      <button
                        type="button"
                        onClick={() => handleOccupantDecision('conteste')}
                        disabled={saving}
                        className="w-full min-h-[44px] px-4 rounded-xl bg-red-700 dark:bg-rose-600 text-white text-sm font-semibold shadow-sm hover:bg-red-800 dark:hover:bg-rose-500 cursor-pointer"
                      >
                        {t('sendContest')}
                      </button>
                    </div>
                  )}
                </div>
              )}
          </div>

          {isLinkedOccupant &&
            currentUser.role === 'occupant' &&
            onOpenOwnPasswordModal && (
              <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {t('aptAccountSecurity')}
                </span>
                <button
                  type="button"
                  onClick={onOpenOwnPasswordModal}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16324F] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>{t('changeMyPwd')}</span>
                </button>
              </div>
            )}

          {currentUser.role === 'super_admin' && totalLots > 1 && (
            <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-2 text-xs font-medium text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t('removeLotBtn')}</span>
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 space-y-2 shadow-control">
                  <p className="text-xs text-rose-900 dark:text-rose-200">
                    {t('confirmDeleteLot')} {apartment.numero} ?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs cursor-pointer"
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteLot}
                      disabled={saving}
                      className="px-3 py-1.5 rounded-lg bg-rose-700 dark:bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                    >
                      {t('deleteLotBtn')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>

          {canSaveAnySection && (
            <div className="shrink-0 px-4 sm:px-6 py-3.5 bg-slate-50 dark:bg-slate-800/85 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium shadow-control hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {t('cancel')}
              </button>
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving || Boolean(dupNumeroLot) || Boolean(dupMeterLot)}
                className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-sm font-bold shadow-sm hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
              >
                {saving ? t('saving') : t('save')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
