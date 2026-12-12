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
import { BlocRange, detectBlocFromNumero } from '../lib/residence';
import { useI18n } from '../lib/i18n';

type BlocFilter = 'TOUS' | 'A' | 'B' | 'C';
type ListeFilter = 'TOUS' | 'vert' | 'rouge';
type OccupationFilter = 'TOUS' | 'occupe' | 'non_occupe';
type SoldeFilter = 'TOUS' | 'positif' | 'nul' | 'negatif';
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
  const { t } = useI18n();
  const [globalSearch, setGlobalSearch] = useState('');
  const [blocFilter, setBlocFilter] = useState<BlocFilter>('TOUS');
  const [etageFilter, setEtageFilter] = useState<string>('TOUS');
  const [occupationFilter, setOccupationFilter] =
    useState<OccupationFilter>('TOUS');
  const [listeFilter, setListeFilter] = useState<ListeFilter>('TOUS');
  const [soldeFilter, setSoldeFilter] = useState<SoldeFilter>('TOUS');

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

  const detectedSearchBloc = useMemo(
    () => detectBlocFromNumero(globalSearch, blocRanges),
    [globalSearch, blocRanges]
  );

  const hasActiveFilters = Boolean(
    globalSearch.trim() ||
      blocFilter !== 'TOUS' ||
      etageFilter !== 'TOUS' ||
      occupationFilter !== 'TOUS' ||
      listeFilter !== 'TOUS' ||
      soldeFilter !== 'TOUS' ||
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

      if (soldeFilter !== 'TOUS') {
        const cents = parseScaledCents(apt.soldeElectricite);
        if (cents === null) return false;
        if (soldeFilter === 'positif' && cents <= 0) return false;
        if (soldeFilter === 'nul' && cents !== 0) return false;
        if (soldeFilter === 'negatif' && cents >= 0) return false;
      }

      if (gNorm) {
        const aptTel = apt.telephone.replace(/[\s.-]/g, '').toLowerCase();
        const matchGlobal =
          matchesNumeroFilter(apt.numero, globalSearch) ||
          normalizeText(apt.occupantNom).includes(gNorm) ||
          normalizeText(apt.sousCompteurSerie).includes(gNorm) ||
          aptTel.includes(gCompact) ||
          `bloc ${apt.bloc.toLowerCase()}`.includes(gNorm) ||
          `etage ${apt.etage.toLowerCase()}`.includes(gNorm);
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
    sortKey,
    sortDir,
  ]);

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-sky-200/60 shrink-0" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-sky-300 shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-sky-300 shrink-0" />
    );
  };

  if (loading && apartments.length === 0) {
    return (
      <div className="bg-white rounded-2xl sm:rounded-3xl shadow-elevated-table border border-slate-200/70 p-10 text-center text-sm text-slate-500">
        {t('loadingApartments')}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Bandeau compact du trimestre + bouton Détails (sans encombrer l'écran téléphone) */}
      {(activeQuarter || canManageReadings) && (
        <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs">
            {activeQuarter ? (
              <>
                <span className="font-bold text-[#16324F] font-mono-tabular">
                  {t('quarterPrefix')}
                  {activeQuarter.trimestre} {activeQuarter.annee}
                </span>
                <span className="text-slate-300">·</span>
                {Number(activeQuarter.prixUnitaireDa) > 0 ? (
                  <>
                    <span className="font-mono-tabular text-slate-700">
                      {t('unitPriceShort')}{' '}
                      <strong className="text-[#16324F]">
                        {Number(activeQuarter.prixUnitaireDa).toFixed(2)} {t('currencyDa')}
                      </strong>
                      /kWh
                    </span>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono-tabular text-slate-700">
                      {t('commonShareShort')}{' '}
                      <strong className="text-[#16324F]">
                        {Number(activeQuarter.partCommunsParLotDa).toFixed(0)} {t('currencyDa')}
                      </strong>
                    </span>
                  </>
                ) : (
                  <span className="text-amber-700 font-medium">
                    {t('waitingSourceBillsShort')}
                  </span>
                )}
                {ownReading && Number(ownReading.montantTotal) > 0 && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="font-mono-tabular font-semibold text-[#16324F]">
                      {t('myLot')}: {Number(ownReading.montantTotal).toFixed(0)} {t('currencyDa')}
                    </span>
                  </>
                )}
              </>
            ) : (
              <span className="text-slate-500">{t('quarterStripEmpty')}</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeQuarter && onOpenBillingDetails && (
              <button
                type="button"
                onClick={() => onOpenBillingDetails(ownReading)}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-[#16324F] text-white text-xs font-semibold hover:bg-[#1E4266] cursor-pointer whitespace-nowrap"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>{t('detailsBtn')}</span>
              </button>
            )}

            {canManageReadings && onOpenQuarterReadings && (
              <button
                type="button"
                onClick={onOpenQuarterReadings}
                className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#16324F] cursor-pointer whitespace-nowrap"
              >
                <ClipboardList className="w-3.5 h-3.5" />
                <span>{t('openQuarterBtn')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Barre supérieure : recherche globale intelligente + filtres rapides */}
      <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full lg:w-auto min-w-0">
            {/* Segmented Bloc filter */}
            <div className="grid grid-cols-4 sm:inline-flex items-center p-1 bg-slate-100 rounded-xl gap-0.5 w-full sm:w-auto">
              {(['TOUS', 'A', 'B', 'C'] as BlocFilter[]).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBlocFilter(b)}
                  className={`min-h-[36px] min-w-0 px-1.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg transition-all truncate cursor-pointer ${
                    blocFilter === b
                      ? 'bg-[#16324F] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {b === 'TOUS'
                    ? `${t('all')} (${apartments.length})`
                    : `${t('colBloc')} ${b} (${blocCounts[b]})`}
                </button>
              ))}
            </div>

            {/* Segmented Liste filter */}
            <div className="grid grid-cols-3 sm:inline-flex items-center p-1 bg-slate-100 rounded-xl gap-0.5 w-full sm:w-auto">
              {(
                [
                  { key: 'TOUS', label: t('allStates') },
                  { key: 'vert', label: t('upToDate') },
                  { key: 'rouge', label: t('late') },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setListeFilter(item.key)}
                  className={`min-h-[36px] min-w-0 px-2 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold rounded-lg transition-all truncate cursor-pointer ${
                    listeFilter === item.key
                      ? 'bg-white text-[#16324F] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="w-full min-h-[40px] ps-10 pe-8 rounded-xl bg-slate-50/70 border border-slate-200 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-[#16324F] focus:ring-2 focus:ring-[#16324F]/15 transition-all"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  aria-label={t('reset')}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t('reset')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Compteur résultats + détection de bloc */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-1 border-t border-slate-100">
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              <strong className="font-mono-tabular text-slate-800">
                {filteredAndSorted.length}
              </strong>{' '}
              / <span className="font-mono-tabular">{apartments.length}</span> {t('lotsUnit')}
            </span>
          </div>

          {detectedSearchBloc && (
            <span className="text-emerald-700 font-medium">
              N°{' '}
              <span className="font-mono-tabular font-semibold">
                {globalSearch.trim()}
              </span>{' '}
              → {t('colBloc')} {detectedSearchBloc}
            </span>
          )}
        </div>
      </div>

      {/* Filtres complémentaires unifiés (Mobile & Desktop) */}
      <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
        <select
          value={etageFilter}
          onChange={(e) => setEtageFilter(e.target.value)}
          aria-label={t('colFloor')}
          className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 shadow-control"
        >
          <option value="TOUS">{t('allFloors')}</option>
          {['1', '2', '3', '4', '5', '6'].map((fl) => (
            <option key={fl} value={fl}>
              {t('floor')} {fl}
            </option>
          ))}
        </select>

        <select
          value={occupationFilter}
          onChange={(e) => setOccupationFilter(e.target.value as OccupationFilter)}
          aria-label={t('colOcc')}
          className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 shadow-control"
        >
          <option value="TOUS">{t('occupiedAndEmpty')}</option>
          <option value="occupe">{t('occupied')}</option>
          <option value="non_occupe">{t('empty')}</option>
        </select>

        {canViewAnyDetails && (
          <select
            value={soldeFilter}
            onChange={(e) => setSoldeFilter(e.target.value as SoldeFilter)}
            aria-label={t('colBalance')}
            className="min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 shadow-control"
          >
            <option value="TOUS">{t('allBalances')}</option>
            <option value="negatif">{t('debtLt0')}</option>
            <option value="nul">{t('settledEq0')}</option>
            <option value="positif">{t('advanceGt0')}</option>
          </select>
        )}

        <div className={`md:hidden flex gap-1.5 ${canViewAnyDetails ? '' : 'col-span-2'}`}>
          <select
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            aria-label={t('sortBlocOrder')}
            className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-800 shadow-control"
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
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl bg-white border border-slate-200 text-slate-700 shadow-control cursor-pointer shrink-0"
          >
            {sortDir === 'asc' ? (
              <ArrowUp className="w-4 h-4" />
            ) : (
              <ArrowDown className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Vue Desktop : Tableau thématique avec tri & recherche intelligente par colonne */}
      <div className="hidden md:block bg-white rounded-2xl sm:rounded-3xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse text-sm">
            <thead>
              {/* En-tête sobre avec tri par colonne */}
              <tr className="bg-[#16324F] text-white text-xs font-semibold">
                <th className="py-3 px-3.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('numero')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'numero' ? 'bg-white/15 text-sky-200' : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colApt')}</span>
                    {renderSortIcon('numero')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('bloc')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'bloc' ? 'bg-white/15 text-sky-200' : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colBloc')}</span>
                    {renderSortIcon('bloc')}
                  </button>
                </th>
                <th className="py-3 px-3 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => toggleSort('etage')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 -ml-2 rounded-lg transition-colors cursor-pointer ${
                      sortKey === 'etage' ? 'bg-white/15 text-sky-200' : 'hover:bg-white/10'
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
                            ? 'bg-white/15 text-sky-200'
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
                            ? 'bg-white/15 text-sky-200'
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
                        ? 'bg-white/15 text-sky-200'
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
                        ? 'bg-white/15 text-sky-200'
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
                        ? 'bg-white/15 text-sky-200'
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
                        ? 'bg-white/15 text-sky-200'
                        : 'hover:bg-white/10'
                    }`}
                  >
                    <span>{t('colBalance')}</span>
                    {renderSortIcon('soldeElectricite')}
                  </button>
                </th>
                <th className="py-3 px-3.5 text-end whitespace-nowrap text-sky-200/90">
                  {t('colAction')}
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredAndSorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={canViewAnyDetails ? 10 : 8}
                    className="py-10 px-6 text-center text-sm text-slate-500"
                  >
                    <p>{t('noAptMatch')}</p>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={resetAllFilters}
                        className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16324F] text-white text-xs font-semibold hover:bg-[#1E4266] cursor-pointer"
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
                    className={`h-11 transition-colors cursor-pointer ${
                      apt.isOwnApartment
                        ? 'bg-sky-50/70 hover:bg-sky-100/70'
                        : 'even:bg-slate-50/45 hover:bg-sky-50/60'
                    }`}
                  >
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[#16324F] font-mono-tabular text-base">
                          {apt.numero}
                        </span>
                        {apt.isOwnApartment && (
                          <span className="text-xs font-semibold text-[#16324F]">
                            · {t('myLot')}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {t('colBloc')} {apt.bloc}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700">
                      {apt.etage || '—'}
                    </td>
                    {canViewAnyDetails && (
                      <>
                        <td className="py-2.5 px-3 text-slate-800">
                          {apt.occupantNom || (
                            <span className="text-slate-400">{t('toFill')}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700 whitespace-nowrap">
                          {apt.telephone || (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </>
                    )}
                    <td className="py-2.5 px-3 font-mono-tabular text-xs text-slate-700">
                      {apt.sousCompteurSerie || (
                        <span className="text-slate-400">{t('toFill')}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-700 whitespace-nowrap">
                      {apt.statutOccupation === 'occupe' ? t('occupied') : t('empty')}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          apt.couleurListe === 'vert'
                            ? 'text-emerald-700'
                            : 'text-rose-700'
                        }`}
                      >
                        {apt.couleurListe === 'vert' ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        )}
                        {apt.couleurListe === 'vert' ? t('upToDate') : t('late')}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-end font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {apt.soldeElectricite !== null ? (
                        `${apt.soldeElectricite} ${t('currencyDa')}`
                      ) : (
                        <span className="text-xs font-normal text-slate-400">
                          {t('privateLabel')}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-end whitespace-nowrap">
                      <span className="text-xs font-semibold text-[#16324F] hover:underline">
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

      {/* Vue Mobile Tactile */}
      <div className="md:hidden bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 divide-y divide-slate-100 overflow-hidden">
        {filteredAndSorted.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            <p>{t('noAptMatch')}</p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#16324F] text-white text-xs font-semibold cursor-pointer"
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
              className={`w-full min-h-[68px] px-4 py-3 flex items-center justify-between gap-3 text-start transition-colors cursor-pointer ${
                apt.isOwnApartment
                  ? 'bg-sky-50/70 active:bg-sky-100'
                  : 'hover:bg-slate-50 active:bg-slate-100'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-[#16324F] font-mono-tabular">
                    {t('apptPrefix')} {apt.numero}
                  </span>
                  <span className="text-xs text-slate-500">
                    {t('colBloc')} {apt.bloc} · {t('floor')} {apt.etage || '—'}
                  </span>
                  {apt.isOwnApartment && (
                    <span className="text-xs font-semibold text-[#16324F]">
                      · {t('myLot')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {apt.occupantNom ? `${apt.occupantNom} · ` : ''}
                  {t('marker')} :{' '}
                  <span className="font-mono-tabular">
                    {apt.sousCompteurSerie || '—'}
                  </span>{' '}
                  · {apt.statutOccupation === 'occupe' ? t('occupied') : t('empty')}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="text-end">
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      apt.couleurListe === 'vert'
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    {apt.couleurListe === 'vert' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    {apt.couleurListe === 'vert' ? t('upToDate') : t('late')}
                  </span>
                  <div className="text-[11px] font-mono-tabular text-slate-600 mt-0.5">
                    {apt.soldeElectricite !== null
                      ? `${apt.soldeElectricite} ${t('currencyDa')}`
                      : t('privateBalance')}
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 rtl:rotate-180" />
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
