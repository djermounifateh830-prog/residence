import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calculator,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  Apartment,
  ApartmentQuarterReadingItem,
  BillingQuarterSummary,
} from '../types';
import {
  BlocRange,
  detectBlocFromNumero,
  isApartmentAttributed,
} from '../lib/residence';
import { useI18n } from '../lib/i18n';

type BlocFilter = 'TOUS' | 'A' | 'B' | 'C';
type ListeFilter = 'TOUS' | 'vert' | 'rouge';
type OccupationFilter = 'TOUS' | 'occupe' | 'non_occupe';
type SoldeFilter = 'TOUS' | 'positif' | 'nul' | 'negatif';
type AttributionFilter = 'TOUS' | 'attribue' | 'non_attribue';
type SortKey =
  | 'lotOrder'
  | 'numero'
  | 'bloc'
  | 'etage'
  | 'occupantNom'
  | 'telephone'
  | 'sousCompteurSerie'
  | 'statutOccupation'
  | 'couleurListe'
  | 'soldeElectricite';
type SortDir = 'asc' | 'desc';

interface ApartmentsTableProps {
  apartments: Apartment[];
  blocRanges: BlocRange[];
  canViewAnyDetails: boolean;
  canManageReadings?: boolean;
  activeQuarter?: BillingQuarterSummary | null;
  ownReading?: ApartmentQuarterReadingItem | null;
  loading: boolean;
  onSelectApartment: (apt: Apartment) => void;
  onOpenBillingDetails?: (reading: ApartmentQuarterReadingItem | null) => void;
  onOpenQuarterReadings?: () => void;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function parseScaledCents(raw: string | null): number | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const neg = trimmed.startsWith('-');
  const unsigned = neg ? trimmed.slice(1) : trimmed;
  const [intPart, fracPart = ''] = unsigned.split('.');
  if (!/^\d+$/.test(intPart) || (fracPart && !/^\d+$/.test(fracPart))) {
    return null;
  }
  const cents = Number(intPart) * 100 + Number((fracPart + '00').slice(0, 2));
  return neg ? -cents : cents;
}

function matchesNumeroFilter(numero: string, queryRaw: string): boolean {
  const q = queryRaw.trim();
  if (!q) return true;

  // Plage intelligente : ex "29-38", "29..38", "29 à 38"
  const rangeMatch = q.match(/^(\d+)\s*(?:-|\.\.|à|a)\s*(\d+)$/i);
  if (rangeMatch) {
    const start = Number(rangeMatch[1]);
    const end = Number(rangeMatch[2]);
    const num = Number(numero.trim());
    if (Number.isInteger(num)) {
      const low = Math.min(start, end);
      const high = Math.max(start, end);
      return num >= low && num <= high;
    }
  }

  // Liste séparée par virgules ou espaces : ex "29, 35, 42"
  if (/[,\s]+/.test(q)) {
    const tokens = q
      .split(/[,\s]+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    if (tokens.length > 1) {
      const lowNum = numero.trim().toLowerCase();
      return tokens.some((tok) => lowNum === tok || lowNum.startsWith(tok));
    }
  }

  return numero.toLowerCase().includes(q.toLowerCase());
}

function compareNatural(a: string, b: string): number {
  const na = Number(a.trim());
  const nb = Number(b.trim());
  if (Number.isFinite(na) && Number.isFinite(nb) && a.trim() !== '' && b.trim() !== '') {
    return na - nb;
  }
  return a.localeCompare(b, 'fr', { numeric: true, sensitivity: 'base' });
}

export function ApartmentsTable({
  apartments,
  blocRanges,
  canViewAnyDetails,
  canManageReadings = false,
  activeQuarter = null,
  ownReading = null,
  loading,
  onSelectApartment,
  onOpenBillingDetails,
  onOpenQuarterReadings,
}: ApartmentsTableProps) {
  const { t, trRoleShort } = useI18n();
  const [globalSearch, setGlobalSearch] = useState('');
  const [blocFilter, setBlocFilter] = useState<BlocFilter>('TOUS');
  const [etageFilter, setEtageFilter] = useState<string>('TOUS');
  const [occupationFilter, setOccupationFilter] =
    useState<OccupationFilter>('TOUS');
  const [listeFilter, setListeFilter] = useState<ListeFilter>('TOUS');
  const [soldeFilter, setSoldeFilter] = useState<SoldeFilter>('TOUS');
  const [attributionFilter, setAttributionFilter] =
    useState<AttributionFilter>('TOUS');

  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Tri
  const [sortKey, setSortKey] = useState<SortKey>('lotOrder');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const blocCounts = useMemo(
    () => ({
      A: apartments.filter((a) => a.bloc === 'A').length,
      B: apartments.filter((a) => a.bloc === 'B').length,
      C: apartments.filter((a) => a.bloc === 'C').length,
    }),
    [apartments]
  );

  const blocScopedApartments = useMemo(
    () =>
      blocFilter === 'TOUS'
        ? apartments
        : apartments.filter((a) => a.bloc === blocFilter),
    [apartments, blocFilter]
  );

  const statusCounts = useMemo(() => {
    const vert = blocScopedApartments.filter((a) => a.couleurListe === 'vert').length;
    const rouge = blocScopedApartments.filter((a) => a.couleurListe === 'rouge').length;
    return {
      total: blocScopedApartments.length,
      vert,
      rouge,
      pctUpToDate:
        blocScopedApartments.length > 0
          ? Math.round((vert / blocScopedApartments.length) * 100)
          : 0,
    };
  }, [blocScopedApartments]);

  const floorOptions = useMemo(() => {
    const vals = Array.from(
      new Set(apartments.map((a) => a.etage.trim()).filter(Boolean))
    );
    if (vals.length === 0) return ['1', '2', '3', '4', '5', '6'];
    return vals.sort(compareNatural);
  }, [apartments]);

  const showBlocColumn = blocFilter === 'TOUS';

  const detectedSearchBloc = useMemo(
    () => detectBlocFromNumero(globalSearch, blocRanges),
    [globalSearch, blocRanges]
  );

  const attributionCounts = useMemo(() => {
    const attributed = blocScopedApartments.filter((a) =>
      isApartmentAttributed(a)
    ).length;
    return {
      attributed,
      unattributed: blocScopedApartments.length - attributed,
    };
  }, [blocScopedApartments]);

  const detectedSearchApt = useMemo(() => {
    const clean = globalSearch.trim().toLowerCase();
    if (!clean) return null;
    return (
      apartments.find((a) => a.numero.trim().toLowerCase() === clean) || null
    );
  }, [apartments, globalSearch]);

  const secondaryFiltersCount =
    (etageFilter !== 'TOUS' ? 1 : 0) +
    (occupationFilter !== 'TOUS' ? 1 : 0) +
    (soldeFilter !== 'TOUS' ? 1 : 0) +
    (attributionFilter !== 'TOUS' ? 1 : 0) +
    (sortKey !== 'lotOrder' || sortDir !== 'asc' ? 1 : 0);

  const hasActiveFilters = Boolean(
    globalSearch.trim() ||
      blocFilter !== 'TOUS' ||
      etageFilter !== 'TOUS' ||
      occupationFilter !== 'TOUS' ||
      listeFilter !== 'TOUS' ||
      soldeFilter !== 'TOUS' ||
      attributionFilter !== 'TOUS' ||
      sortKey !== 'lotOrder' ||
      sortDir !== 'asc'
  );

  const resetAllFilters = () => {
    setGlobalSearch('');
    setBlocFilter('TOUS');
    setEtageFilter('TOUS');
    setOccupationFilter('TOUS');
    setListeFilter('TOUS');
    setSoldeFilter('TOUS');
    setAttributionFilter('TOUS');
    setSortKey('lotOrder');
    setSortDir('asc');
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const gNorm = normalizeText(globalSearch);
    const gCompact = globalSearch.replace(/[\s.-]/g, '').toLowerCase();

    const filtered = apartments.filter((apt) => {
      if (blocFilter !== 'TOUS' && apt.bloc !== blocFilter) return false;
      if (etageFilter !== 'TOUS' && apt.etage !== etageFilter) return false;
      if (
        occupationFilter !== 'TOUS' &&
        apt.statutOccupation !== occupationFilter
      ) {
        return false;
      }
      if (listeFilter !== 'TOUS' && apt.couleurListe !== listeFilter) {
        return false;
      }

      if (canViewAnyDetails && attributionFilter !== 'TOUS') {
        const attributed = isApartmentAttributed(apt);
        if (attributionFilter === 'attribue' && !attributed) return false;
        if (attributionFilter === 'non_attribue' && attributed) return false;
      }

      if (soldeFilter !== 'TOUS') {
        const cents = parseScaledCents(apt.soldeElectricite);
        if (cents === null) return false;
        if (soldeFilter === 'positif' && cents <= 0) return false;
        if (soldeFilter === 'nul' && cents !== 0) return false;
        if (soldeFilter === 'negatif' && cents >= 0) return false;
      }

      if (gNorm) {
        const aptTel = apt.telephone.replace(/[\s.-]/g, '').toLowerCase();
        const roleText =
          apt.assignedUserRole && apt.assignedUserRole !== 'occupant'
            ? normalizeText(trRoleShort(apt.assignedUserRole))
            : '';
        const attrText = isApartmentAttributed(apt)
          ? 'attribue'
          : 'non attribue a saisir';
        const matchGlobal =
          matchesNumeroFilter(apt.numero, globalSearch) ||
          normalizeText(apt.occupantNom).includes(gNorm) ||
          normalizeText(apt.sousCompteurSerie).includes(gNorm) ||
          aptTel.includes(gCompact) ||
          `bloc ${apt.bloc.toLowerCase()}`.includes(gNorm) ||
          `etage ${apt.etage.toLowerCase()}`.includes(gNorm) ||
          (roleText ? roleText.includes(gNorm) : false) ||
          (canViewAnyDetails && attrText.includes(gNorm));
        if (!matchGlobal) return false;
      }

      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortKey) {
        case 'lotOrder':
          cmp = a.lotOrder - b.lotOrder;
          break;
        case 'numero':
          cmp = compareNatural(a.numero, b.numero);
          break;
        case 'bloc':
          cmp = a.bloc.localeCompare(b.bloc) || compareNatural(a.numero, b.numero);
          break;
        case 'etage':
          cmp = compareNatural(a.etage || '99', b.etage || '99') || compareNatural(a.numero, b.numero);
          break;
        case 'occupantNom':
          cmp = (a.occupantNom || 'zzz').localeCompare(
            b.occupantNom || 'zzz',
            'fr',
            { sensitivity: 'base' }
          );
          break;
        case 'telephone':
          cmp = (a.telephone || 'zzz').localeCompare(b.telephone || 'zzz');
          break;
        case 'sousCompteurSerie':
          cmp = compareNatural(
            a.sousCompteurSerie || 'zzz',
            b.sousCompteurSerie || 'zzz'
          );
          break;
        case 'statutOccupation':
          cmp =
            a.statutOccupation.localeCompare(b.statutOccupation) ||
            compareNatural(a.numero, b.numero);
          break;
        case 'couleurListe':
          cmp = a.couleurListe.localeCompare(b.couleurListe);
          break;
        case 'soldeElectricite': {
          const ca = parseScaledCents(a.soldeElectricite);
          const cb = parseScaledCents(b.soldeElectricite);
          if (ca === null && cb === null) cmp = 0;
          else if (ca === null) cmp = 1;
          else if (cb === null) cmp = -1;
          else cmp = ca - cb;
          break;
        }
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return sorted;
  }, [
    apartments,
    globalSearch,
    blocFilter,
    etageFilter,
    occupationFilter,
    listeFilter,
    soldeFilter,
    attributionFilter,
    canViewAnyDetails,
    trRoleShort,
    sortKey,
    sortDir,
  ]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-white shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-white shrink-0" />
    );
  };

  const getBalanceTextClass = (raw: string | null) => {
    if (raw === null) return 'text-slate-600 dark:text-slate-400 font-semibold';
    const cents = parseScaledCents(raw);
    if (cents === null) return 'text-[#0F2942] dark:text-slate-100';
    if (cents < 0) return 'text-rose-700 dark:text-rose-400';
    if (cents > 0) return 'text-emerald-700 dark:text-emerald-400';
    return 'text-[#0F2942] dark:text-slate-100';
  };

  if (loading && apartments.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200 dark:border-slate-800 p-10 text-center text-sm font-medium text-slate-700 dark:text-slate-300">
        {t('loadingApartments')}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* Bandeau compact du trimestre + actions */}
      {(activeQuarter || canManageReadings) && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/90 dark:border-slate-800 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
            {activeQuarter ? (
              <>
                <span className="font-bold text-[#0F2942] dark:text-slate-100 font-mono-tabular">
                  {t('quarterPrefix')}
                  {activeQuarter.trimestre} {activeQuarter.annee}
                </span>
                <span className="text-slate-400 dark:text-slate-500">·</span>
                {Number(activeQuarter.prixUnitaireDa) > 0 ? (
                  <>
                    <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {t('unitPriceShort')}{' '}
                      <strong className="text-[#0F2942] dark:text-slate-100">
                        {Number(activeQuarter.prixUnitaireDa).toFixed(2)} {t('currencyDa')}
                      </strong>
                      /kWh
                    </span>
                    <span className="text-slate-400 dark:text-slate-500">·</span>
                    <span className="font-mono-tabular text-slate-700 dark:text-slate-300">
                      {t('commonShareShort')}{' '}
                      <strong className="text-[#0F2942] dark:text-slate-100">
                        {Number(activeQuarter.partCommunsParLotDa).toFixed(0)} {t('currencyDa')}
                      </strong>
                    </span>
                  </>
                ) : (
                  <span className="text-amber-800 dark:text-amber-300 font-semibold">
                    {t('waitingSourceBillsShort')}
                  </span>
                )}
                {ownReading && Number(ownReading.montantTotal) > 0 && (
                  <>
                    <span className="text-slate-400 dark:text-slate-500">·</span>
                    <span className="font-mono-tabular font-bold text-blue-700 dark:text-blue-400">
                      {t('myLot')}: {Number(ownReading.montantTotal).toFixed(0)} {t('currencyDa')}
                    </span>
                  </>
                )}
              </>
            ) : (
              <span className="text-slate-600 dark:text-slate-400 font-medium">{t('quarterStripEmpty')}</span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeQuarter && onOpenBillingDetails && (
              <button
                type="button"
                onClick={() => onOpenBillingDetails(ownReading)}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>{t('detailsBtn')}</span>
              </button>
            )}

            {canManageReadings && onOpenQuarterReadings && (
              <button
                type="button"
                onClick={onOpenQuarterReadings}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-[#0F2942] dark:text-slate-100 cursor-pointer whitespace-nowrap"
              >
                <ClipboardList className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                <span>{t('openQuarterBtn')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Synthèse visuelle interactive (À jour / En retard / Tous) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/90 dark:border-slate-800 p-3 sm:p-3.5 space-y-2.5">
        <div className="grid grid-cols-3 gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setListeFilter('TOUS')}
            className={`min-h-[58px] px-2.5 py-2 rounded-xl border text-start transition-all cursor-pointer flex flex-col justify-between ${
              listeFilter === 'TOUS'
                ? 'bg-[#0F2942] dark:bg-blue-600 text-white border-[#0F2942] dark:border-blue-500 shadow-sm'
                : 'bg-slate-50 dark:bg-slate-800/80 text-[#0F2942] dark:text-slate-100 border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-500/60'
            }`}
          >
            <span
              className={`text-[11px] font-semibold truncate ${
                listeFilter === 'TOUS' ? 'text-slate-200 dark:text-blue-100' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t('all')}
            </span>
            <span className="text-lg sm:text-xl font-extrabold font-mono-tabular leading-none mt-1">
              {statusCounts.total}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setListeFilter(listeFilter === 'vert' ? 'TOUS' : 'vert')}
            className={`min-h-[58px] px-2.5 py-2 rounded-xl border text-start transition-all cursor-pointer flex flex-col justify-between ${
              listeFilter === 'vert'
                ? 'bg-emerald-700 dark:bg-emerald-600 text-white border-emerald-700 dark:border-emerald-500 shadow-sm'
                : 'bg-emerald-50 dark:bg-emerald-950/45 text-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800/70 hover:bg-emerald-100/80 dark:hover:bg-emerald-950/70'
            }`}
          >
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-bold truncate ${
                listeFilter === 'vert' ? 'text-emerald-100' : 'text-emerald-800 dark:text-emerald-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('upToDate')}</span>
            </span>
            <span className="text-lg sm:text-xl font-extrabold font-mono-tabular leading-none mt-1">
              {statusCounts.vert}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setListeFilter(listeFilter === 'rouge' ? 'TOUS' : 'rouge')}
            className={`min-h-[58px] px-2.5 py-2 rounded-xl border text-start transition-all cursor-pointer flex flex-col justify-between ${
              listeFilter === 'rouge'
                ? 'bg-rose-700 dark:bg-rose-600 text-white border-rose-700 dark:border-rose-500 shadow-sm'
                : 'bg-rose-50 dark:bg-rose-950/45 text-rose-950 dark:text-rose-200 border-rose-300 dark:border-rose-800/70 hover:bg-rose-100/80 dark:hover:bg-rose-950/70'
            }`}
          >
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-bold truncate ${
                listeFilter === 'rouge' ? 'text-rose-100' : 'text-rose-800 dark:text-rose-300'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{t('late')}</span>
            </span>
            <span className="text-lg sm:text-xl font-extrabold font-mono-tabular leading-none mt-1">
              {statusCounts.rouge}
            </span>
          </button>
        </div>

        {/* Barre visuelle de proportion À jour / En retard */}
        {statusCounts.total > 0 && (
          <div className="flex items-center gap-2.5">
            <div
              className="flex-1 h-2 rounded-full bg-rose-200 dark:bg-rose-950/70 overflow-hidden"
              aria-hidden="true"
            >
              <div
                className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
                style={{ width: `${statusCounts.pctUpToDate}%` }}
              />
            </div>
            <span className="text-[11px] font-bold font-mono-tabular text-slate-700 dark:text-slate-300 shrink-0">
              {statusCounts.pctUpToDate}% {t('upToDate').toLowerCase()}
            </span>
          </div>
        )}
      </div>

      {/* Barre de recherche + Bloc + Bouton Filtres mobile */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/90 dark:border-slate-800 p-3 sm:p-3.5 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
          {/* Segmented Bloc filter */}
          <div className="grid grid-cols-4 sm:inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl gap-1 w-full lg:w-auto">
            {(['TOUS', 'A', 'B', 'C'] as BlocFilter[]).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setBlocFilter(b)}
                className={`min-h-[40px] min-w-0 px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold rounded-lg transition-all truncate cursor-pointer ${
                  blocFilter === b
                    ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#0F2942] dark:hover:text-white hover:bg-white/70 dark:hover:bg-slate-700/70'
                }`}
              >
                {b === 'TOUS'
                  ? `${t('all')} (${apartments.length})`
                  : `${t('colBloc')} ${b} (${blocCounts[b]})`}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <Search className="w-4 h-4 text-slate-600 dark:text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="w-full min-h-[44px] ps-10 pe-8 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-[#0F2942] dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400 focus:ring-2 focus:ring-blue-700/15 dark:focus:ring-blue-400/20 transition-all"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  aria-label={t('reset')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-600 dark:text-slate-400 hover:text-[#0F2942] dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className={`md:hidden inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                showMobileFilters || secondaryFiltersCount > 0
                  ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 dark:border-blue-500/70 text-blue-800 dark:text-blue-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-[#0F2942] dark:text-slate-200'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>{showMobileFilters ? t('hideFiltersBtn') : t('filtersBtn')}</span>
              {secondaryFiltersCount > 0 && (
                <span className="font-mono-tabular">({secondaryFiltersCount})</span>
              )}
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                aria-label={t('reset')}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 text-xs font-bold text-[#0F2942] dark:text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="hidden sm:inline">{t('reset')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Compteur résultats + détection de bloc */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1.5">
            <span>
              <strong className="font-mono-tabular text-[#0F2942] dark:text-slate-100">
                {filteredAndSorted.length}
              </strong>{' '}
              / <span className="font-mono-tabular font-semibold">{apartments.length}</span>{' '}
              {t('lotsUnit')}
            </span>
          </div>

          {detectedSearchBloc && (
            <span className="text-emerald-800 dark:text-emerald-400 font-semibold">
              N°{' '}
              <span className="font-mono-tabular font-bold">
                {globalSearch.trim()}
              </span>{' '}
              → {t('colBloc')} {detectedSearchBloc}
              {canViewAnyDetails && detectedSearchApt && (
                <>
                  {' '}
                  ·{' '}
                  {isApartmentAttributed(detectedSearchApt)
                    ? `${t('statusAttributed')}${
                        detectedSearchApt.assignedUserRole &&
                        detectedSearchApt.assignedUserRole !== 'occupant'
                          ? ` (${trRoleShort(detectedSearchApt.assignedUserRole)})`
                          : ''
                      }`
                    : t('statusUnattributed')}
                </>
              )}
            </span>
          )}
        </div>
      </div>

      {/* Filtres complémentaires (repliés par défaut sur téléphone, visibles sur desktop) */}
      <div
        className={`${
          showMobileFilters ? 'grid' : 'hidden'
        } md:flex md:flex-wrap grid-cols-2 items-center gap-2`}
      >
        <select
          value={etageFilter}
          onChange={(e) => setEtageFilter(e.target.value)}
          aria-label={t('colFloor')}
          className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0F2942] dark:text-slate-100 shadow-control"
        >
          <option value="TOUS">{t('allFloors')}</option>
          {floorOptions.map((fl) => (
            <option key={fl} value={fl}>
              {t('floor')} {fl}
            </option>
          ))}
        </select>

        <select
          value={occupationFilter}
          onChange={(e) => setOccupationFilter(e.target.value as OccupationFilter)}
          aria-label={t('colOcc')}
          className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0F2942] dark:text-slate-100 shadow-control"
        >
          <option value="TOUS">{t('occupiedAndEmpty')}</option>
          <option value="occupe">{t('occupied')}</option>
          <option value="non_occupe">{t('empty')}</option>
        </select>

        {canViewAnyDetails && (
          <>
            <select
              value={attributionFilter}
              onChange={(e) =>
                setAttributionFilter(e.target.value as AttributionFilter)
              }
              aria-label={t('allAttribution')}
              className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0F2942] dark:text-slate-100 shadow-control"
            >
              <option value="TOUS">{t('allAttribution')}</option>
              <option value="attribue">
                {t('attributedOnly')} ({attributionCounts.attributed})
              </option>
              <option value="non_attribue">
                {t('unattributedOnly')} ({attributionCounts.unattributed})
              </option>
            </select>

            <select
              value={soldeFilter}
              onChange={(e) => setSoldeFilter(e.target.value as SoldeFilter)}
              aria-label={t('colBalance')}
              className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0F2942] dark:text-slate-100 shadow-control"
            >
              <option value="TOUS">{t('allBalances')}</option>
              <option value="negatif">{t('debtLt0')}</option>
              <option value="nul">{t('settledEq0')}</option>
              <option value="positif">{t('advanceGt0')}</option>
            </select>
          </>
        )}

        <div className={`md:hidden flex gap-1.5 ${canViewAnyDetails ? '' : 'col-span-2'}`}>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            aria-label={t('sortBlocOrder')}
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs font-semibold text-[#0F2942] dark:text-slate-100 shadow-control"
          >
            <option value="lotOrder">{t('sortBlocOrder')}</option>
            <option value="numero">{t('sortAptNum')}</option>
            <option value="etage">{t('sortFloor')}</option>
            {canViewAnyDetails && (
              <option value="occupantNom">{t('sortOwner')}</option>
            )}
            <option value="soldeElectricite">{t('sortBalance')}</option>
            <option value="couleurListe">{t('sortState')}</option>
          </select>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            aria-label="Inverser l'ordre de tri"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-[#0F2942] dark:text-slate-100 shadow-control cursor-pointer shrink-0"
          >
            {sortDir === 'asc' ? (
              <ArrowUp className="w-4 h-4" />
            ) : (
              <ArrowDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Vue Desktop : Tableau haute lisibilité */}
      <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-elevated-table border border-slate-200/90 dark:border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-sm">
            <thead>
              <tr className="bg-[#0F2942] dark:bg-slate-800 text-white text-xs font-semibold">
                <th className="py-3 px-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('numero')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'numero' ? 'bg-white/20 text-white' : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colApt')}</span>
                    {renderSortIcon('numero')}
                  </button>
                </th>
                {showBlocColumn && (
                  <th className="py-3 px-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => toggleSort('bloc')}
                      className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                        sortKey === 'bloc' ? 'bg-white/20 text-white' : 'hover:bg-white/10'
                      }`}
                    >
                      <span>{t('colBloc')}</span>
                      {renderSortIcon('bloc')}
                    </button>
                  </th>
                )}
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('etage')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'etage' ? 'bg-white/20 text-white' : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colFloor')}</span>
                    {renderSortIcon('etage')}
                  </button>
                </th>
                {canViewAnyDetails && (
                  <>
                    <th className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('occupantNom')}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                          sortKey === 'occupantNom'
                            ? 'bg-white/20 text-white'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        <span>{t('colOwner')}</span>
                        {renderSortIcon('occupantNom')}
                      </button>
                    </th>
                    <th className="py-3 px-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => toggleSort('telephone')}
                        className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                          sortKey === 'telephone'
                            ? 'bg-white/20 text-white'
                            : 'hover:bg-white/10'
                        }`}
                      >
                        <span>{t('colPhone')}</span>
                        {renderSortIcon('telephone')}
                      </button>
                    </th>
                  </>
                )}
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('sousCompteurSerie')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'sousCompteurSerie'
                        ? 'bg-white/20 text-white'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colMeter')}</span>
                    {renderSortIcon('sousCompteurSerie')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('statutOccupation')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'statutOccupation'
                        ? 'bg-white/20 text-white'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colOcc')}</span>
                    {renderSortIcon('statutOccupation')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('couleurListe')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'couleurListe'
                        ? 'bg-white/20 text-white'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colList')}</span>
                    {renderSortIcon('couleurListe')}
                  </button>
                </th>
                <th className="py-3 px-3 text-end whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('soldeElectricite')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -me-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'soldeElectricite'
                        ? 'bg-white/20 text-white'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colBalance')}</span>
                    {renderSortIcon('soldeElectricite')}
                  </button>
                </th>
                <th className="py-3 px-3.5 text-end whitespace-nowrap text-slate-200">
                  {t('colAction')}
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={(canViewAnyDetails ? 9 : 7) + (showBlocColumn ? 1 : 0)}
                    className="py-10 px-6 text-center text-sm text-slate-700 dark:text-slate-300"
                  >
                    <p>{t('noAptMatch')}</p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('resetFilters')}</span>
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredAndSorted.map((apt) => (
                  <tr
                    key={apt.id}
                    onClick={() => onSelectApartment(apt)}
                    className={`h-12 transition-colors cursor-pointer ${
                      apt.isOwnApartment
                        ? 'bg-blue-50/80 dark:bg-blue-950/40 hover:bg-blue-100/70 dark:hover:bg-blue-950/60'
                        : apt.couleurListe === 'rouge'
                          ? 'bg-rose-50/45 dark:bg-rose-950/25 hover:bg-rose-100/50 dark:hover:bg-rose-950/40'
                          : 'even:bg-slate-50/60 dark:even:bg-slate-800/35 hover:bg-blue-50/40 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-extrabold text-[#0F2942] dark:text-slate-100 font-mono-tabular text-base">
                          {apt.numero}
                        </span>
                        {apt.isOwnApartment && (
                          <span className="text-xs font-bold text-blue-700 dark:text-blue-400">
                            · {t('myLot')}
                          </span>
                        )}
                      </div>
                    </td>
                    {showBlocColumn && (
                      <td className="py-2.5 px-3 text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {t('colBloc')} {apt.bloc}
                      </td>
                    )}
                    <td className="py-2.5 px-3 font-mono-tabular text-xs font-medium text-slate-800 dark:text-slate-200">
                      {apt.etage || '—'}
                    </td>
                    {canViewAnyDetails && (
                      <>
                        <td className="py-2.5 px-3 font-medium text-[#0F2942] dark:text-slate-100">
                          <div>
                            {apt.occupantNom ? (
                              <span>{apt.occupantNom}</span>
                            ) : (
                              <span className="text-amber-800 dark:text-amber-400 font-medium">
                                {t('toFill')}
                              </span>
                            )}
                            {apt.assignedUserRole &&
                              apt.assignedUserRole !== 'occupant' && (
                                <span className="ms-1.5 text-xs font-bold text-blue-700 dark:text-blue-400">
                                  · {trRoleShort(apt.assignedUserRole)}
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {apt.telephone || (
                            <span className="text-slate-600 dark:text-slate-500">—</span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-800 dark:text-slate-200">
                      {apt.sousCompteurSerie || (
                        <span className="text-amber-800 dark:text-amber-400 font-medium">{t('toFill')}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs whitespace-nowrap">
                      {apt.statutOccupation === 'occupe' ? (
                        <span className="text-slate-700 dark:text-slate-300 font-medium">{t('occupied')}</span>
                      ) : (
                        <span className="text-amber-800 dark:text-amber-400 font-semibold font-mono-tabular">
                          {t('empty')} ({apt.poids ?? 0}%)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-bold ${
                          apt.couleurListe === 'vert'
                            ? 'text-emerald-800 dark:text-emerald-400'
                            : 'text-rose-800 dark:text-rose-400'
                        }`}
                      >
                        {apt.couleurListe === 'vert' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-700 dark:text-rose-400" />
                        )}
                        {apt.couleurListe === 'vert' ? t('upToDate') : t('late')}
                      </span>
                    </td>
                    <td
                      className={`py-2.5 px-3 text-end font-mono-tabular font-bold whitespace-nowrap ${getBalanceTextClass(
                        apt.soldeElectricite
                      )}`}
                    >
                      {apt.soldeElectricite !== null ? (
                        `${apt.soldeElectricite} ${t('currencyDa')}`
                      ) : (
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          {t('privateLabel')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-end whitespace-nowrap">
                      <span className="text-xs font-bold text-blue-700 dark:text-blue-400 hover:underline">
                        {t('open')}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Vue Mobile Tactile : Cartes lisibles plein soleil */}
      <div className="md:hidden space-y-2.5">
        {filteredAndSorted.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-700 dark:text-slate-300">
            <p>{t('noAptMatch')}</p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-3 inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('reset')}</span>
              </button>
            )}
          </div>
        ) : (
          filteredAndSorted.map((apt) => (
            <button
              key={apt.id}
              type="button"
              onClick={() => onSelectApartment(apt)}
              className={`w-full min-h-[78px] p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-start transition-colors cursor-pointer ${
                apt.isOwnApartment
                  ? 'bg-blue-50 dark:bg-blue-950/45 border-blue-400 dark:border-blue-500/70 shadow-sm active:bg-blue-100 dark:active:bg-blue-950/70'
                  : apt.couleurListe === 'rouge'
                    ? 'bg-rose-50/50 dark:bg-rose-950/30 border-rose-200/90 dark:border-rose-800/60 shadow-control active:bg-rose-100/70 dark:active:bg-rose-950/50'
                    : 'bg-white dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 shadow-control active:bg-slate-50 dark:active:bg-slate-800'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {/* Vignette numérique haute visibilité */}
                <div
                  className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 font-mono-tabular font-extrabold text-base ${
                    apt.isOwnApartment
                      ? 'bg-blue-700 dark:bg-blue-600 text-white'
                      : apt.couleurListe === 'vert'
                        ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800/70'
                        : 'bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-800/70'
                  }`}
                >
                  {apt.numero}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-sm font-bold truncate ${
                        apt.occupantNom
                          ? 'text-[#0F2942] dark:text-slate-100'
                          : 'text-amber-800 dark:text-amber-400 font-semibold'
                      }`}
                    >
                      {apt.occupantNom || t('ownerToEnterShort')}
                    </span>
                    {apt.assignedUserRole &&
                      apt.assignedUserRole !== 'occupant' && (
                        <span className="text-xs font-bold text-blue-700 dark:text-blue-400 shrink-0">
                          · {trRoleShort(apt.assignedUserRole)}
                        </span>
                      )}
                    {apt.isOwnApartment && (
                      <span className="text-xs font-bold text-blue-700 dark:text-blue-400 shrink-0">
                        · {t('myLot')}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300 truncate mt-0.5">
                    {showBlocColumn ? `${t('colBloc')} ${apt.bloc} · ` : ''}
                    {t('floor')} {apt.etage || '—'} ·{' '}
                    <span
                      className={
                        apt.statutOccupation === 'occupe'
                          ? 'text-slate-700 dark:text-slate-300 font-medium'
                          : 'text-amber-800 dark:text-amber-400 font-semibold'
                      }
                    >
                      {apt.statutOccupation === 'occupe'
                        ? t('occupied')
                        : `${t('empty')} (${apt.poids ?? 0}%)`}
                    </span>
                  </p>

                  {apt.sousCompteurSerie && (
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono-tabular truncate mt-0.5">
                      {t('marker')} : {apt.sousCompteurSerie}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-end">
                  <div
                    className={`text-sm font-extrabold font-mono-tabular ${getBalanceTextClass(
                      apt.soldeElectricite
                    )}`}
                  >
                    {apt.soldeElectricite !== null
                      ? `${apt.soldeElectricite} ${t('currencyDa')}`
                      : t('privateBalance')}
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-bold mt-0.5 ${
                      apt.couleurListe === 'vert'
                        ? 'text-emerald-800 dark:text-emerald-400'
                        : 'text-rose-800 dark:text-rose-400'
                    }`}
                  >
                    {apt.couleurListe === 'vert' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-rose-700 dark:text-rose-400" />
                    )}
                    {apt.couleurListe === 'vert' ? t('upToDate') : t('late')}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-600 dark:text-slate-400 rtl:rotate-180 shrink-0" />
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
