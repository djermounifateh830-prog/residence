import { Component, ErrorInfo, ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  Building2,
  Calculator,
  FileText,
  Gauge,
  Plus,
  Settings2,
  Users,
  Wallet,
} from 'lucide-react';
import { auth } from './lib/firebase';
import { ApiError, AuthCredential, apiRequest, publicPost } from './lib/api';
import { deriveBlocRanges } from './lib/residence';
import {
  DEFAULT_ROLE_PERMISSIONS,
  getDefaultPermissionsForRole,
} from './lib/permissions';
import { LanguageSwitcher, useI18n } from './lib/i18n';
import { ThemeSwitcher } from './lib/theme';
import {
  Apartment,
  ApartmentQuarterReadingItem,
  AppUser,
  BillingOverviewResponse,
  ProfilePermissions,
  ResidenceTreasurySummary,
  RolePermissionsMap,
} from './types';
import { AuthGate } from './components/AuthGate';
import { ApartmentsTable } from './components/ApartmentsTable';
import { SourceMetersView } from './components/SourceMetersView';
import { ApartmentDrawer } from './components/ApartmentDrawer';
import { AddApartmentModal } from './components/AddApartmentModal';
import { BlocDistributionModal } from './components/BlocDistributionModal';
import { UsersRolesView } from './components/UsersRolesView';
import { AuditLogView } from './components/AuditLogView';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { TreasuryView } from './components/TreasuryView';
import { BillingBreakdownModal } from './components/BillingBreakdownModal';
import { QuarterReadingsModal } from './components/QuarterReadingsModal';
import { CalculatorModal } from './components/CalculatorModal';

type ActiveTab = 'apartments' | 'sources' | 'treasury' | 'users' | 'audit';

class TabErrorBoundary extends Component<
  { resetKey: string; children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return {
      hasError: true,
      message: error?.message || "Erreur d'affichage.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Tab render error:', error, info);
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/80 p-5 space-y-3 text-sm text-rose-900 dark:text-rose-200"
        >
          <p className="font-semibold">
            Impossible d’afficher cet onglet ({this.state.message}).
          </p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="min-h-[38px] px-4 rounded-xl bg-rose-700 dark:bg-rose-600 text-white text-xs font-bold hover:bg-rose-800 dark:hover:bg-rose-500 cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const { t, trRole } = useI18n();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const authReady = firebaseReady && sessionReady;

  const [currentUser, setCurrentUser] = useState<AppUser | null>(null);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionsMap>(
    DEFAULT_ROLE_PERMISSIONS
  );
  const [myPermissions, setMyPermissions] = useState<ProfilePermissions>(
    DEFAULT_ROLE_PERMISSIONS.occupant
  );
  const [superAdminExists, setSuperAdminExists] = useState(true);
  const [installCodeRequired, setInstallCodeRequired] = useState(false);

  const [claimPhone, setClaimPhone] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [installCodeInput, setInstallCodeInput] = useState('');
  const [claimingSuperAdmin, setClaimingSuperAdmin] = useState(false);

  const [apartments, setApartments] = useState<Apartment[]>([]);
  const [treasury, setTreasury] = useState<ResidenceTreasurySummary | null>(null);
  const [billingOverview, setBillingOverview] =
    useState<BillingOverviewResponse | null>(null);
  const [selectedQuarterId, setSelectedQuarterId] = useState<number | undefined>(
    undefined
  );
  const [showBillingDetailsModal, setShowBillingDetailsModal] = useState(false);
  const [detailsFocusedReading, setDetailsFocusedReading] =
    useState<ApartmentQuarterReadingItem | null>(null);
  const [showQuarterReadingsModal, setShowQuarterReadingsModal] =
    useState(false);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('apartments');

  const [selectedApartment, setSelectedApartment] = useState<Apartment | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBlocModal, setShowBlocModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showCalculator, setShowCalculator] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setFirebaseReady(true);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', {
      credentials: 'include',
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    })
      .then((res) => (res.ok ? res.json() : { authenticated: false }))
      .then((data: { authenticated?: boolean; token?: string; user?: AppUser }) => {
        if (!active) return;
        if (data.authenticated && data.token && data.user) {
          setSessionToken(data.token);
          setCurrentUser(data.user);
        }
      })
      .catch(() => {
        // pas de session persistée
      })
      .finally(() => {
        if (active) setSessionReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const authCred: AuthCredential | null = useMemo(() => {
    if (sessionToken) return { type: 'session', token: sessionToken };
    if (firebaseUser) return { type: 'firebase', user: firebaseUser };
    return null;
  }, [sessionToken, firebaseUser]);

  const loadResidenceData = useCallback(async (cred: AuthCredential) => {
    setLoadingData(true);
    setError(null);
    try {
      const meRes = await apiRequest<{
        user: AppUser;
        superAdminExists: boolean;
        installCodeRequired: boolean;
        rolePermissions?: RolePermissionsMap;
        myPermissions?: ProfilePermissions;
      }>(cred, '/api/me');
      setCurrentUser(meRes.user);
      setSuperAdminExists(meRes.superAdminExists);
      setInstallCodeRequired(meRes.installCodeRequired);
      if (meRes.rolePermissions) {
        setRolePermissions(meRes.rolePermissions);
      }
      setMyPermissions(
        meRes.myPermissions || getDefaultPermissionsForRole(meRes.user.role)
      );

      const aptRes = await apiRequest<{ apartments: Apartment[] }>(
        cred,
        '/api/apartments'
      );
      setApartments(aptRes.apartments);
      setSelectedApartment((prev) =>
        prev ? aptRes.apartments.find((a) => a.id === prev.id) || null : null
      );

      try {
        const qParam = selectedQuarterId ? `?quarterId=${selectedQuarterId}` : '';
        const billRes = await apiRequest<BillingOverviewResponse>(
          cred,
          `/api/billing/overview${qParam}`
        );
        setBillingOverview(billRes);
      } catch {
        setBillingOverview(null);
      }

      const resolvedPerms =
        meRes.myPermissions || getDefaultPermissionsForRole(meRes.user.role);
      const canFetchTreasury =
        meRes.user.role === 'super_admin' ||
        resolvedPerms.canViewDetailedBalances ||
        resolvedPerms.canCollectPayments ||
        resolvedPerms.canManageExpenses ||
        meRes.user.canViewDetailedBalances;

      if (canFetchTreasury) {
        try {
          const trRes = await apiRequest<{ treasury: ResidenceTreasurySummary }>(
            cred,
            '/api/treasury'
          );
          setTreasury(trRes.treasury);
        } catch {
          setTreasury(null);
        }
      } else {
        setTreasury(null);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 401 && cred.type === 'session') {
        setSessionToken(null);
        setCurrentUser(null);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les données de la résidence.'
      );
    } finally {
      setLoadingData(false);
    }
  }, [selectedQuarterId]);

  const handleSelectBillingQuarter = useCallback(
    async (quarterId: number) => {
      setSelectedQuarterId(quarterId);
      if (!authCred) return;
      try {
        const billRes = await apiRequest<BillingOverviewResponse>(
          authCred,
          `/api/billing/overview?quarterId=${quarterId}`
        );
        setBillingOverview(billRes);
      } catch {
        // ignore transient switch error
      }
    },
    [authCred]
  );

  useEffect(() => {
    if (authCred) {
      loadResidenceData(authCred);
    } else {
      setCurrentUser(null);
      setApartments([]);
      setBillingOverview(null);
    }
  }, [authCred, loadResidenceData]);

  const handleSessionLogin = (token: string, user: AppUser) => {
    setSessionToken(token);
    setCurrentUser(user);
  };

  const handleClaimSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authCred) return;
    setClaimingSuperAdmin(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/auth/claim-super-admin', {
        method: 'POST',
        body: JSON.stringify({
          phone: claimPhone,
          password: claimPassword,
          installCode: installCodeInput,
        }),
      });
      await loadResidenceData(authCred);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible d'activer le rôle Super Admin."
      );
    } finally {
      setClaimingSuperAdmin(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await publicPost('/api/auth/logout', {});
    } catch {
      // ignorer erreur réseau lors de la déconnexion
    }
    setSessionToken(null);
    setCurrentUser(null);
    setApartments([]);
    setActiveTab('apartments');
    if (firebaseUser) {
      await signOut(auth);
    }
  };

  const canViewTreasuryTab = Boolean(
    currentUser &&
      (currentUser.role === 'super_admin' ||
        myPermissions.canViewDetailedBalances ||
        myPermissions.canCollectPayments ||
        myPermissions.canManageExpenses ||
        currentUser.canViewDetailedBalances)
  );

  const canAccessAdminTabs = Boolean(
    currentUser && currentUser.role !== 'occupant'
  );

  const canViewJournalTab = myPermissions.canViewJournal;

  const canViewAnyDetails =
    myPermissions.canViewDetailedBalances ||
    Boolean(currentUser?.canViewDetailedBalances);

  const canManageQuarterReadings = Boolean(
    currentUser &&
      (currentUser.role === 'super_admin' ||
        myPermissions.canEditApartments ||
        myPermissions.canManageExpenses ||
        myPermissions.canCollectPayments ||
        myPermissions.canValidateIndex)
  );

  const blocRanges = useMemo(
    () => deriveBlocRanges(apartments),
    [apartments]
  );

  const mobileTabs = useMemo(() => {
    const items: Array<{
      key: ActiveTab;
      label: string;
      icon: typeof Building2;
    }> = [
      { key: 'apartments', label: t('navAppartsShort'), icon: Building2 },
      { key: 'sources', label: t('navSourcesShort'), icon: Gauge },
    ];
    if (canViewTreasuryTab) {
      items.push({ key: 'treasury', label: t('navTreasury'), icon: Wallet });
    }
    if (canAccessAdminTabs) {
      items.push({ key: 'users', label: t('navTeam'), icon: Users });
    }
    if (canViewJournalTab) {
      items.push({ key: 'audit', label: t('navJournal'), icon: FileText });
    }
    return items;
  }, [canViewTreasuryTab, canAccessAdminTabs, canViewJournalTab, t]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#EEF2F6] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar : compacte pour téléphone, 3 zones claires sur desktop */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-8">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('apartments');
          }}
          className="min-w-0 text-sm sm:text-lg font-bold tracking-tight text-[#0F2942] dark:text-slate-100 whitespace-nowrap truncate"
        >
          {t('appName')}
        </a>

        {authCred && currentUser && (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('apartments')}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'apartments'
                  ? 'border-blue-700 dark:border-blue-400 text-[#0F2942] dark:text-white font-bold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-[#0F2942] dark:hover:text-slate-100'
              }`}
            >
              {t('navAppartsFull')}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sources')}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'sources'
                  ? 'border-blue-700 dark:border-blue-400 text-[#0F2942] dark:text-white font-bold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-[#0F2942] dark:hover:text-slate-100'
              }`}
            >
              {t('navSourcesFull')}
            </button>
            {canViewTreasuryTab && (
              <button
                type="button"
                onClick={() => setActiveTab('treasury')}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'treasury'
                    ? 'border-blue-700 dark:border-blue-400 text-[#0F2942] dark:text-white font-bold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-[#0F2942] dark:hover:text-slate-100'
                }`}
              >
                {t('navTreasury')}
              </button>
            )}
            {canAccessAdminTabs && (
              <button
                type="button"
                onClick={() => setActiveTab('users')}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'users'
                    ? 'border-blue-700 dark:border-blue-400 text-[#0F2942] dark:text-white font-bold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-[#0F2942] dark:hover:text-slate-100'
                }`}
              >
                {t('navTeam')}
              </button>
            )}
            {canViewJournalTab && (
              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'audit'
                    ? 'border-blue-700 dark:border-blue-400 text-[#0F2942] dark:text-white font-bold'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-[#0F2942] dark:hover:text-slate-100'
                }`}
              >
                {t('navJournal')}
              </button>
            )}
          </nav>
        )}

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {authCred && (
            <button
              type="button"
              onClick={() => setShowCalculator((prev) => !prev)}
              aria-label={t('calculatorTitle')}
              title={t('calculatorTitle')}
              className="min-h-[36px] min-w-[36px] px-2 sm:px-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
            >
              <Calculator className="w-4 h-4 text-[#0F2942] dark:text-blue-400" />
              <span className="hidden lg:inline">{t('calculatorTitle')}</span>
            </button>
          )}
          <ThemeSwitcher />
          <LanguageSwitcher compact />
          {authCred && (
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[36px] px-2 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t('signOut')}
            </button>
          )}
        </div>
      </header>

      {!authReady ? (
        <main className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
          {t('checkingSession')}
        </main>
      ) : !authCred ? (
        <main className="flex-1">
          <AuthGate onSessionLogin={handleSessionLogin} />
        </main>
      ) : (
        <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-4 sm:py-6 pb-24 md:pb-10 space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                <span className="font-mono-tabular font-semibold text-slate-800 dark:text-slate-200">
                  {currentUser?.username ||
                    currentUser?.phone ||
                    currentUser?.email}
                </span>
                {currentUser ? ` · ${trRole(currentUser.role)}` : ''}
                {currentUser?.apartmentId
                  ? ` · ${t('apptPrefix')} ${
                      apartments.find((a) => a.id === currentUser.apartmentId)
                        ?.numero || '—'
                    }`
                  : ''}
              </p>
              <h1 className="text-xl sm:text-2xl font-bold text-[#0F2942] dark:text-slate-50 tracking-tight mt-0.5 text-balance">
                {activeTab === 'apartments'
                  ? `${t('navAppartsFull')} (${apartments.length})`
                  : activeTab === 'sources'
                    ? t('titleSources')
                    : activeTab === 'treasury'
                      ? t('titleTreasury')
                      : activeTab === 'users'
                        ? t('titleTeam')
                        : t('titleJournal')}
              </h1>
            </div>

            {activeTab === 'apartments' && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {myPermissions.canEditApartments && (
                  <button
                    type="button"
                    onClick={() => setShowAddModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-blue-800 dark:hover:bg-blue-500 active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{t('addLotBtn')}</span>
                  </button>
                )}

                {currentUser?.role === 'super_admin' && (
                  <button
                    type="button"
                    onClick={() => setShowBlocModal(true)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs sm:text-sm font-semibold text-[#0F2942] dark:text-slate-100 shadow-control hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    <Settings2 className="w-4 h-4" />
                    <span>{t('blocsBtn')}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {currentUser?.mustChangePassword && (
            <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200">
                {t('mustChangePwdBanner')}
              </p>
              <button
                type="button"
                onClick={() => setShowPasswordModal(true)}
                className="min-h-[38px] px-4 rounded-xl bg-amber-900 dark:bg-amber-600 text-white text-xs font-semibold hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('changeMyPwd')}
              </button>
            </div>
          )}

          {currentUser && !superAdminExists && (
            <form
              onSubmit={handleClaimSuperAdmin}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-control"
            >
              <div>
                <h2 className="text-base font-bold text-[#16324F] dark:text-slate-100">
                  {t('activateSuperAdminTitle')}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                  {t('activateSuperAdminDesc')}
                </p>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <input
                  type="tel"
                  required
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value)}
                  placeholder={t('phonePlaceholder')}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 font-mono-tabular"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  placeholder={t('pwdMin6Placeholder')}
                  className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
                {installCodeRequired && (
                  <input
                    type="password"
                    required
                    value={installCodeInput}
                    onChange={(e) => setInstallCodeInput(e.target.value)}
                    placeholder={t('installCodePlaceholder')}
                    className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                  />
                )}
                <button
                  type="submit"
                  disabled={claimingSuperAdmin}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-sm font-semibold hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {claimingSuperAdmin ? t('activating') : t('activate')}
                </button>
              </div>
            </form>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-sm"
            >
              {error}
            </div>
          )}

          {activeTab === 'apartments' && (
            <ApartmentsTable
              apartments={apartments}
              blocRanges={blocRanges}
              canViewAnyDetails={canViewAnyDetails}
              canManageReadings={canManageQuarterReadings}
              activeQuarter={billingOverview?.activeQuarter ?? null}
              ownReading={billingOverview?.ownReading ?? null}
              loading={loadingData}
              onSelectApartment={setSelectedApartment}
              onOpenBillingDetails={(reading) => {
                setDetailsFocusedReading(reading);
                setShowBillingDetailsModal(true);
              }}
              onOpenQuarterReadings={() => setShowQuarterReadingsModal(true)}
            />
          )}

          {activeTab === 'sources' && currentUser && (
            <SourceMetersView
              currentUser={currentUser}
              myPermissions={myPermissions}
              authCred={authCred}
            />
          )}

          {activeTab === 'treasury' && currentUser && canViewTreasuryTab && (
            <TreasuryView
              currentUser={currentUser}
              myPermissions={myPermissions}
              authCred={authCred}
              treasury={treasury}
              onUpdated={() => loadResidenceData(authCred)}
            />
          )}

          {activeTab === 'users' && currentUser && canAccessAdminTabs && (
            <TabErrorBoundary resetKey={`${activeTab}-${apartments.length}`}>
              <UsersRolesView
                currentUser={currentUser}
                authCred={authCred}
                apartments={apartments}
                rolePermissions={rolePermissions}
                onChanged={() => loadResidenceData(authCred)}
                onOpenOwnPasswordModal={() => setShowPasswordModal(true)}
                onGoToApartments={() => {
                  setActiveTab('apartments');
                  if (apartments.length === 0 && myPermissions.canEditApartments) {
                    setShowAddModal(true);
                  }
                }}
                onEditApartment={(apt) => {
                  setActiveTab('apartments');
                  setSelectedApartment(apt);
                }}
              />
            </TabErrorBoundary>
          )}

          {activeTab === 'audit' && canViewJournalTab && (
            <AuditLogView authCred={authCred} />
          )}
        </main>
      )}

      {/* Navigation mobile fixe en bas — zone pouce haute lisibilité */}
      {authCred && currentUser && (
        <nav
          className={`md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 shadow-[0_-4px_18px_rgba(15,41,66,0.08)] dark:shadow-[0_-4px_18px_rgba(0,0,0,0.45)] grid items-center ${
            mobileTabs.length >= 5
              ? 'grid-cols-5'
              : mobileTabs.length === 4
                ? 'grid-cols-4'
                : mobileTabs.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-2'
          }`}
        >
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors px-1 ${
                  active
                    ? 'text-blue-700 dark:text-blue-400 font-bold'
                    : 'text-slate-600 dark:text-slate-400 font-medium hover:text-[#0F2942] dark:hover:text-slate-100'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="w-8 h-0.5 rounded-full bg-blue-700 dark:bg-blue-400 mb-0.5"
                  />
                )}
                <Icon className={`w-5 h-5 ${active ? 'stroke-[2.25]' : ''}`} />
                <span className="text-[11px] leading-tight truncate max-w-full">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      {authCred && currentUser && (
        <>
          <ApartmentDrawer
            apartment={selectedApartment}
            apartmentsList={apartments}
            billingOverview={billingOverview}
            currentUser={currentUser}
            myPermissions={myPermissions}
            authCred={authCred}
            totalLots={apartments.length}
            blocRanges={blocRanges}
            onClose={() => setSelectedApartment(null)}
            onSelectApartment={setSelectedApartment}
            onUpdated={() => loadResidenceData(authCred)}
            onOpenBillingDetails={(reading) => {
              setDetailsFocusedReading(reading);
              setShowBillingDetailsModal(true);
            }}
            onOpenOwnPasswordModal={() => setShowPasswordModal(true)}
          />
          <BillingBreakdownModal
            isOpen={showBillingDetailsModal}
            quarters={billingOverview?.quarters ?? []}
            activeQuarter={billingOverview?.activeQuarter ?? null}
            readings={billingOverview?.readings ?? []}
            focusedReading={
              detailsFocusedReading &&
              billingOverview?.activeQuarter &&
              detailsFocusedReading.quarterId === billingOverview.activeQuarter.id
                ? detailsFocusedReading
                : detailsFocusedReading
                  ? billingOverview?.readings.find(
                      (r) => r.apartmentId === detailsFocusedReading.apartmentId
                    ) ?? billingOverview?.ownReading ?? null
                  : billingOverview?.ownReading ?? null
            }
            onSelectQuarterId={handleSelectBillingQuarter}
            onClose={() => setShowBillingDetailsModal(false)}
          />
          <QuarterReadingsModal
            isOpen={showQuarterReadingsModal}
            overview={billingOverview}
            currentUser={currentUser}
            myPermissions={myPermissions}
            authCred={authCred}
            onSelectQuarterId={handleSelectBillingQuarter}
            onUpdated={async (next) => {
              setBillingOverview(next);
              if (next.activeQuarter) {
                setSelectedQuarterId(next.activeQuarter.id);
              }
              await loadResidenceData(authCred);
            }}
            onOpenDetails={() => {
              setDetailsFocusedReading(billingOverview?.ownReading ?? null);
              setShowBillingDetailsModal(true);
            }}
            onClose={() => setShowQuarterReadingsModal(false)}
          />
          <AddApartmentModal
            isOpen={showAddModal}
            apartments={apartments}
            blocRanges={blocRanges}
            authCred={authCred}
            onClose={() => setShowAddModal(false)}
            onSuccess={() => loadResidenceData(authCred)}
            onOpenExistingApartment={(apt) => {
              setShowAddModal(false);
              setSelectedApartment(apt);
            }}
          />
          <BlocDistributionModal
            isOpen={showBlocModal}
            blocRanges={blocRanges}
            totalLots={apartments.length}
            authCred={authCred}
            onClose={() => setShowBlocModal(false)}
            onSuccess={() => loadResidenceData(authCred)}
          />
          <ChangePasswordModal
            isOpen={showPasswordModal}
            authCred={authCred}
            onClose={() => setShowPasswordModal(false)}
            onSuccess={() => loadResidenceData(authCred)}
          />
          <CalculatorModal
            isOpen={showCalculator}
            onClose={() => setShowCalculator(false)}
          />
        </>
      )}
    </div>
  );
}
