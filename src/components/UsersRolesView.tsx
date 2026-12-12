import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  RotateCcw,
  Search,
  ShieldCheck,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Apartment,
  AppUser,
  PermissionKey,
  RolePermissionsMap,
  UserRole,
} from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';
import {
  DEFAULT_ROLE_PERMISSIONS,
  EDITABLE_ROLES,
  PERMISSION_DEFINITIONS,
  PermissionDomain,
  STAFF_CREATABLE_ROLES,
  getDelegateBlocForRole,
} from '../lib/permissions';
import { isApartmentConfigured } from '../lib/residence';

function delegateRoleForBloc(bloc: string): 'delegue_a' | 'delegue_b' | 'delegue_c' {
  if (bloc === 'B') return 'delegue_b';
  if (bloc === 'C') return 'delegue_c';
  return 'delegue_a';
}

interface UsersRolesViewProps {
  currentUser: AppUser;
  authCred: AuthCredential;
  apartments: Apartment[];
  rolePermissions: RolePermissionsMap;
  onChanged: () => Promise<void>;
  onOpenOwnPasswordModal: () => void;
  onGoToApartments?: () => void;
  onEditApartment?: (apt: Apartment) => void;
}

type UsersSubTab = 'rights' | 'profiles' | 'passwords';
type StaffCreatableRole = (typeof STAFF_CREATABLE_ROLES)[number];

const ROLE_ORDER: Record<UserRole, number> = {
  super_admin: 0,
  tresorier: 1,
  admin: 2,
  delegue_a: 3,
  delegue_b: 4,
  delegue_c: 5,
  controleur: 6,
  occupant: 7,
};

const PERMISSION_DOMAINS: PermissionDomain[] = ['finance', 'technique', 'audit'];

export function UsersRolesView({
  currentUser,
  authCred,
  apartments,
  rolePermissions,
  onChanged,
  onOpenOwnPasswordModal,
  onGoToApartments,
  onEditApartment,
}: UsersRolesViewProps) {
  const { t, trRole, trRoleShort, trRoleDesc, trDomain, trPerm } = useI18n();
  const [subTab, setSubTab] = useState<UsersSubTab>('profiles');
  const [usersList, setUsersList] = useState<AppUser[]>([]);
  const [localPerms, setLocalPerms] = useState<RolePermissionsMap>(
    rolePermissions || DEFAULT_ROLE_PERMISSIONS
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [savingRolePerm, setSavingRolePerm] = useState<string | null>(null);

  // Liste des comptes appartements : uniquement sur demande
  const [showApartmentAccounts, setShowApartmentAccounts] = useState(false);
  const [aptSearchQuery, setAptSearchQuery] = useState('');

  // Attribution de profil à un appartement existant configuré
  const [showAssignPanel, setShowAssignPanel] = useState(false);
  const [assignAptId, setAssignAptId] = useState<string>('');
  const [assignRole, setAssignRole] = useState<StaffCreatableRole>('tresorier');
  const [assigning, setAssigning] = useState(false);
  const [assignFormError, setAssignFormError] = useState<string | null>(null);

  // Gestion des mots de passe
  const [selectedAptUserId, setSelectedAptUserId] = useState<string>('');
  const [customAptPassword, setCustomAptPassword] = useState('');
  const [staffPasswordDrafts, setStaffPasswordDrafts] = useState<
    Record<number, string>
  >({});
  const [editingStaffPwdId, setEditingStaffPwdId] = useState<number | null>(null);
  const [showAllAptPasswords, setShowAllAptPasswords] = useState(false);

  useEffect(() => {
    setLocalPerms(rolePermissions || DEFAULT_ROLE_PERMISSIONS);
  }, [rolePermissions]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ users?: AppUser[] }>(
        authCred,
        '/api/users'
      );
      setUsersList(Array.isArray(data?.users) ? data.users : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [authCred]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const safeApartments = useMemo(
    () => (Array.isArray(apartments) ? apartments : []),
    [apartments]
  );

  const staffUsers = useMemo(
    () =>
      usersList
        .filter((u) => u && u.role !== 'occupant')
        .sort(
          (a, b) =>
            (ROLE_ORDER[a.role] ?? 99) - (ROLE_ORDER[b.role] ?? 99) ||
            (a.id ?? 0) - (b.id ?? 0)
        ),
    [usersList]
  );

  const occupantUsers = useMemo(
    () =>
      usersList
        .filter((u) => u && u.role === 'occupant')
        .sort((a, b) =>
          String(a.username || a.displayName || '').localeCompare(
            String(b.username || b.displayName || ''),
            'fr',
            { numeric: true, sensitivity: 'base' }
          )
        ),
    [usersList]
  );

  const filteredOccupants = useMemo(() => {
    const q = aptSearchQuery.trim().toLowerCase();
    if (!q) return occupantUsers;
    return occupantUsers.filter((u) => {
      const apt = safeApartments.find((a) => a.id === u.apartmentId);
      return (
        String(u.username || '').toLowerCase().includes(q) ||
        String(u.displayName || '').toLowerCase().includes(q) ||
        (apt
          ? `${apt.numero || ''} ${apt.occupantNom || ''} bloc ${apt.bloc || ''}`
              .toLowerCase()
              .includes(q)
          : false)
      );
    });
  }, [occupantUsers, aptSearchQuery, safeApartments]);

  const sortedApartments = useMemo(
    () =>
      [...safeApartments].sort((a, b) =>
        String(a.numero || '').localeCompare(String(b.numero || ''), 'fr', {
          numeric: true,
          sensitivity: 'base',
        })
      ),
    [safeApartments]
  );

  const configuredApartments = useMemo(
    () => sortedApartments.filter((a) => isApartmentConfigured(a)),
    [sortedApartments]
  );

  const unconfiguredApartments = useMemo(
    () => sortedApartments.filter((a) => !isApartmentConfigured(a)),
    [sortedApartments]
  );

  const staffByApartmentId = useMemo(() => {
    const map = new Map<number, AppUser>();
    for (const u of usersList) {
      if (u && u.role !== 'occupant' && u.apartmentId && !map.has(u.apartmentId)) {
        map.set(u.apartmentId, u);
      }
    }
    return map;
  }, [usersList]);

  const availableConfiguredApartments = useMemo(
    () => configuredApartments.filter((a) => !staffByApartmentId.has(a.id)),
    [configuredApartments, staffByApartmentId]
  );

  const availableUnconfiguredApartments = useMemo(
    () => unconfiguredApartments.filter((a) => !staffByApartmentId.has(a.id)),
    [unconfiguredApartments, staffByApartmentId]
  );

  const alreadyAssignedStaffCount =
    configuredApartments.length - availableConfiguredApartments.length;

  const selectedAssignAnyApt = useMemo(
    () => sortedApartments.find((a) => String(a.id) === assignAptId) || null,
    [sortedApartments, assignAptId]
  );

  const selectedAssignHolder = useMemo(
    () =>
      selectedAssignAnyApt
        ? staffByApartmentId.get(selectedAssignAnyApt.id) || null
        : null,
    [selectedAssignAnyApt, staffByApartmentId]
  );

  const selectedAssignApt = useMemo(
    () =>
      selectedAssignAnyApt &&
      isApartmentConfigured(selectedAssignAnyApt) &&
      !selectedAssignHolder
        ? selectedAssignAnyApt
        : null,
    [selectedAssignAnyApt, selectedAssignHolder]
  );

  const selectedAssignUnconfiguredApt = useMemo(
    () =>
      selectedAssignAnyApt &&
      !isApartmentConfigured(selectedAssignAnyApt) &&
      !selectedAssignHolder
        ? selectedAssignAnyApt
        : null,
    [selectedAssignAnyApt, selectedAssignHolder]
  );

  const assignRoleOptions = useMemo<StaffCreatableRole[]>(() => {
    if (!selectedAssignAnyApt) {
      return ['tresorier', 'delegue_a', 'controleur', 'admin'];
    }
    return ['tresorier', delegateRoleForBloc(selectedAssignAnyApt.bloc), 'controleur', 'admin'];
  }, [selectedAssignAnyApt]);

  const configuredOccupantUsers = useMemo(
    () =>
      occupantUsers.filter((u) => {
        const apt = apartments.find((a) => a.id === u.apartmentId);
        return Boolean(apt && isApartmentConfigured(apt));
      }),
    [occupantUsers, apartments]
  );

  const selectedAptUser = useMemo(
    () =>
      configuredOccupantUsers.find((u) => String(u.id) === selectedAptUserId) || null,
    [configuredOccupantUsers, selectedAptUserId]
  );

  const handleToggleRolePermission = async (
    targetRole: (typeof EDITABLE_ROLES)[number],
    key: PermissionKey,
    nextVal: boolean
  ) => {
    setSavingRolePerm(`${targetRole}:${key}`);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ rolePermissions: RolePermissionsMap }>(
        authCred,
        `/api/role-permissions/${targetRole}`,
        {
          method: 'PUT',
          body: JSON.stringify({ [key]: nextVal }),
        }
      );
      setLocalPerms(res.rolePermissions);
      await onChanged();
      setSuccessMsg(
        `${t('colAssignedProfile')} · ${trRole(targetRole)}`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de modifier ce droit.'
      );
    } finally {
      setSavingRolePerm(null);
    }
  };

  const handleResetDefaultPermissions = async () => {
    setSavingRolePerm('reset');
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await apiRequest<{ rolePermissions: RolePermissionsMap }>(
        authCred,
        '/api/role-permissions/reset',
        { method: 'POST' }
      );
      setLocalPerms(res.rolePermissions);
      await onChanged();
      setSuccessMsg('Droits par profil rétablis aux valeurs par défaut.');
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Réinitialisation impossible.'
      );
    } finally {
      setSavingRolePerm(null);
    }
  };

  const handleUpdateUser = async (
    targetId: number,
    updates: Partial<{
      role: UserRole;
      apartmentId: number | null;
      blocReferent: 'A' | 'B' | 'C' | null;
      canViewDetailedBalances: boolean;
      isActive: boolean;
    }>
  ) => {
    setSavingId(targetId);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, `/api/users/${targetId}`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      await loadUsers();
      await onChanged();
      setSuccessMsg('Attribution mise à jour.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setSavingId(null);
    }
  };

  const handleAssignApartmentRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setAssignFormError(null);
    setSuccessMsg(null);

    if (apartments.length === 0) {
      const msg = t('noResidenceLotsNotice');
      setAssignFormError(msg);
      setError(msg);
      return;
    }

    if (selectedAssignHolder && selectedAssignAnyApt) {
      const msg = t('errAptAlreadyAttributed')
        .replace('{num}', selectedAssignAnyApt.numero)
        .replace('{bloc}', selectedAssignAnyApt.bloc)
        .replace(
          '{holder}',
          selectedAssignHolder.displayName || selectedAssignHolder.username || ''
        )
        .replace('{role}', trRole(selectedAssignHolder.role));
      setAssignFormError(msg);
      setError(msg);
      return;
    }

    if (selectedAssignUnconfiguredApt) {
      const msg = t('errAptNotConfigured')
        .replace('{num}', selectedAssignUnconfiguredApt.numero)
        .replace('{bloc}', selectedAssignUnconfiguredApt.bloc);
      setAssignFormError(msg);
      setError(msg);
      return;
    }

    if (configuredApartments.length === 0) {
      const msg = t('errNoConfiguredApt');
      setAssignFormError(msg);
      setError(msg);
      return;
    }

    if (availableConfiguredApartments.length === 0) {
      const msg = t('allConfiguredAssignedNotice').replace(
        '{count}',
        String(configuredApartments.length)
      );
      setAssignFormError(msg);
      setError(msg);
      return;
    }

    if (!assignAptId) {
      const msg = t('errChooseAptFirst');
      setAssignFormError(msg);
      setError(msg);
      return;
    }

    const chosenApt = availableConfiguredApartments.find(
      (a) => String(a.id) === assignAptId
    );
    if (!chosenApt) {
      const fallback = selectedAssignAnyApt
        ? t('errAptNotConfigured')
            .replace('{num}', selectedAssignAnyApt.numero)
            .replace('{bloc}', selectedAssignAnyApt.bloc)
        : t('errNoConfiguredApt');
      setAssignFormError(fallback);
      setError(fallback);
      return;
    }

    setAssigning(true);
    setError(null);
    const isDelegate = getDelegateBlocForRole(assignRole) !== null;
    const resolvedRole = isDelegate ? delegateRoleForBloc(chosenApt.bloc) : assignRole;
    try {
      await apiRequest(authCred, '/api/users/assign-apartment', {
        method: 'POST',
        body: JSON.stringify({
          apartmentId: chosenApt.id,
          role: resolvedRole,
          blocReferent: isDelegate ? chosenApt.bloc : null,
        }),
      });
      setAssignAptId('');
      setAssignFormError(null);
      setShowAssignPanel(false);
      await loadUsers();
      await onChanged();
      setSuccessMsg(
        `${trRole(resolvedRole)} · ${t('apptPrefix')} ${chosenApt.numero}`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Attribution impossible.';
      setAssignFormError(msg);
      setError(msg);
    } finally {
      setAssigning(false);
    }
  };

  const handleResetPassword = async (u: AppUser, customPwd?: string) => {
    setSavingId(u.id);
    setError(null);
    setSuccessMsg(null);
    try {
      await apiRequest(authCred, `/api/users/${u.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify(
          customPwd && customPwd.trim() ? { newPassword: customPwd.trim() } : {}
        ),
      });
      await loadUsers();
      setEditingStaffPwdId(null);
      setCustomAptPassword('');
      setStaffPasswordDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.id];
        return copy;
      });
      setSuccessMsg(
        customPwd && customPwd.trim()
          ? `Nouveau mot de passe défini pour ${u.displayName || u.username}.`
          : `Mot de passe réinitialisé sur le N° d'appartement (${u.username}).`
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Réinitialisation impossible.'
      );
    } finally {
      setSavingId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200/70 dark:border-slate-800 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        {t('loadingUsers')}
      </div>
    );
  }

  const isSuperAdmin = currentUser.role === 'super_admin';
  const effectiveAssignRole: StaffCreatableRole =
    getDelegateBlocForRole(assignRole) !== null && selectedAssignAnyApt
      ? delegateRoleForBloc(selectedAssignAnyApt.bloc)
      : assignRole;

  return (
    <div className="space-y-5">
      {/* Navigation interne sobre en 3 volets */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/80 dark:border-slate-800 p-2.5">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              {
                key: 'profiles',
                label: `${t('teamTab')} (${staffUsers.length})`,
                icon: UserCheck,
              },
              {
                key: 'rights',
                label: t('rightsTab'),
                icon: ShieldCheck,
              },
              {
                key: 'passwords',
                label: t('passwordsTab'),
                icon: KeyRound,
              },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSubTab(tab.key);
                  setError(null);
                  setSuccessMsg(null);
                  setAssignFormError(null);
                }}
                className={`inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-sm'
                    : 'text-slate-700 dark:text-slate-300 hover:text-[#0F2942] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {subTab === 'profiles' && isSuperAdmin && (
          <button
            type="button"
            onClick={() => {
              setAssignFormError(null);
              setError(null);
              setShowAssignPanel((prev) => !prev);
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold shadow-sm hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>{t('assignProfileBtn')}</span>
          </button>
        )}

        {subTab === 'rights' && isSuperAdmin && (
          <button
            type="button"
            disabled={savingRolePerm === 'reset'}
            onClick={handleResetDefaultPermissions}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#0F2942] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('defaultBtn')}</span>
          </button>
        )}
      </div>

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

      {/* VOLET 1 : DÉFINITION DES DROITS PAR PROFIL */}
      {subTab === 'rights' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-400 px-1">
            {t('rolesSeparationDesc')}
          </p>

          {/* Desktop : Tableau complet des 8 profils groupé par domaine */}
          <div className="hidden lg:block bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200/70 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-sm">
                <thead>
                  <tr className="bg-[#0F2942] dark:bg-slate-800 text-white text-xs font-semibold">
                    <th className="py-3.5 px-5">{t('rightColHeader')}</th>
                    <th className="py-3.5 px-3 text-center whitespace-nowrap">
                      {trRoleShort('super_admin')}
                    </th>
                    {EDITABLE_ROLES.map((r) => (
                      <th
                        key={r}
                        className="py-3.5 px-3 text-center whitespace-nowrap"
                        title={trRoleDesc(r)}
                      >
                        {trRoleShort(r)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {PERMISSION_DOMAINS.map((domain) => {
                    const domainPerms = PERMISSION_DEFINITIONS.filter(
                      (p) => p.domain === domain
                    );
                    return (
                      <FragmentGroup
                        key={domain}
                        domain={domain}
                        domainPerms={domainPerms}
                        localPerms={localPerms}
                        isSuperAdmin={isSuperAdmin}
                        savingRolePerm={savingRolePerm}
                        onToggle={handleToggleRolePermission}
                        trRole={trRole}
                        trDomain={trDomain}
                        trPerm={trPerm}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              {t('delegatesScopeNote')}
            </div>
          </div>

          {/* Mobile / Tablette : Cartes par profil groupées par domaine */}
          <div className="lg:hidden space-y-3">
            {EDITABLE_ROLES.map((r) => (
              <div
                key={r}
                className="bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/80 dark:border-slate-800 overflow-hidden"
              >
                <div className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 py-3 text-white">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>{trRole(r)}</span>
                    {getDelegateBlocForRole(r) && (
                      <span className="text-sky-200 font-normal">
                        {t('scopeBloc')} {getDelegateBlocForRole(r)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-sky-100/80 mt-0.5">
                    {trRoleDesc(r)}
                  </p>
                </div>

                <div>
                  {PERMISSION_DOMAINS.map((domain) => {
                    const domainPerms = PERMISSION_DEFINITIONS.filter(
                      (p) => p.domain === domain
                    );
                    return (
                      <div key={domain}>
                        <div className="bg-slate-50 dark:bg-slate-800/80 px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-[#16324F] dark:text-slate-200 border-y border-slate-200/70 dark:border-slate-800">
                          {trDomain(domain)}
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800">
                          {domainPerms.map((perm) => {
                            const checked = localPerms?.[r]?.[perm.key] ?? false;
                            const busy = savingRolePerm === `${r}:${perm.key}`;
                            const permTxt = trPerm(perm.key);
                            return (
                              <label
                                key={perm.key}
                                className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#16324F] dark:text-slate-100">
                                    {permTxt.label}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                    {permTxt.description}
                                  </div>
                                </div>
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!isSuperAdmin || busy}
                                  onChange={(e) =>
                                    handleToggleRolePermission(
                                      r,
                                      perm.key,
                                      e.target.checked
                                    )
                                  }
                                  className="w-5 h-5 rounded border-slate-300 dark:border-slate-600 accent-[#16324F] dark:accent-blue-500 shrink-0"
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VOLET 2 : ATTRIBUTION DES PROFILS */}
      {subTab === 'profiles' && (
        <div className="space-y-4">
          {configuredApartments.length === 0 ? (
            <div
              role="alert"
              className="rounded-2xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/80 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-control"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-xs sm:text-sm font-medium text-amber-950 dark:text-amber-100">
                  {apartments.length === 0
                    ? t('noResidenceLotsNotice')
                    : t('noConfiguredLotsTeamNotice')}
                </p>
              </div>
              {onGoToApartments && (
                <button
                  type="button"
                  onClick={onGoToApartments}
                  className="min-h-[40px] px-4 rounded-xl bg-amber-900 dark:bg-amber-600 text-white text-xs font-bold hover:bg-amber-800 dark:hover:bg-amber-500 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  {t('goToApartmentsBtn')}
                </button>
              )}
            </div>
          ) : (
            unconfiguredApartments.length > 0 &&
            isSuperAdmin && (
              <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/70 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    {t('partialConfiguredLotsNotice')
                      .replace('{configured}', String(configuredApartments.length))
                      .replace('{total}', String(apartments.length))
                      .replace('{unconfigured}', String(unconfiguredApartments.length))}
                  </span>
                </div>
                {onGoToApartments && (
                  <button
                    type="button"
                    onClick={onGoToApartments}
                    className="min-h-[34px] px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 font-semibold hover:bg-amber-100/60 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {t('goToApartmentsBtn')}
                  </button>
                )}
              </div>
            )
          )}

          {showAssignPanel && isSuperAdmin && (
            <form
              noValidate
              onSubmit={handleAssignApartmentRole}
              className="bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200/80 dark:border-slate-800 overflow-hidden"
            >
              <div className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-5 py-3.5 text-white flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold">
                    {t('assignProfileTitle')}
                  </h3>
                  <p className="text-[11px] text-sky-100/85 mt-0.5">
                    {t('assignProfileSub')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowAssignPanel(false);
                    setAssignFormError(null);
                  }}
                  className="text-sky-100 hover:text-white cursor-pointer"
                  aria-label={t('close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                {configuredApartments.length === 0 && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-950 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span>
                        {apartments.length === 0
                          ? t('noResidenceLotsNotice')
                          : t('configureAptFirstNotice')}
                      </span>
                    </div>
                    {onGoToApartments && (
                      <button
                        type="button"
                        onClick={onGoToApartments}
                        className="min-h-[34px] px-3 rounded-lg bg-amber-900 dark:bg-amber-600 text-white text-xs font-semibold hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {t('goToApartmentsBtn')}
                      </button>
                    )}
                  </div>
                )}

                {configuredApartments.length > 0 &&
                  availableConfiguredApartments.length === 0 && (
                    <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 text-xs text-blue-900 dark:text-blue-200">
                      {t('allConfiguredAssignedNotice').replace(
                        '{count}',
                        String(configuredApartments.length)
                      )}
                    </div>
                  )}

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t('aptInListLabel')}
                    </label>
                    <select
                      disabled={
                        availableConfiguredApartments.length === 0 &&
                        availableUnconfiguredApartments.length === 0
                      }
                      value={assignAptId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setAssignAptId(nextId);
                        setAssignFormError(null);
                        setError(null);
                        const nextApt = sortedApartments.find(
                          (a) => String(a.id) === nextId
                        );
                        if (nextApt && getDelegateBlocForRole(assignRole) !== null) {
                          setAssignRole(delegateRoleForBloc(nextApt.bloc));
                        }
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 font-mono-tabular shadow-control disabled:bg-slate-100 dark:disabled:bg-slate-800/50 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                    >
                      <option value="">
                        {sortedApartments.length === 0
                          ? t('noConfiguredAptOption')
                          : configuredApartments.length === 0
                            ? `${t('noConfiguredAptOption')} (${availableUnconfiguredApartments.length})`
                            : availableConfiguredApartments.length === 0
                              ? t('noAvailableTeamLot')
                              : t('chooseApt')}
                      </option>
                      {availableConfiguredApartments.length > 0 && (
                        <optgroup label={t('availableLotsGroup')}>
                          {availableConfiguredApartments.map((a) => (
                            <option key={a.id} value={a.id}>
                              {t('apptPrefix')} {a.numero} ({t('colBloc')} {a.bloc}) — {a.occupantNom}
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {availableUnconfiguredApartments.length > 0 && (
                        <optgroup label={t('incompleteLotsGroup')}>
                          {availableUnconfiguredApartments.map((a) => (
                            <option key={a.id} value={a.id}>
                              {t('apptPrefix')} {a.numero} ({t('colBloc')} {a.bloc}) — {t('unconfiguredAptTag')}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {selectedAssignApt
                        ? `${t('personalLotProtected')} (${t('apptPrefix')} ${selectedAssignApt.numero} · ${t('colBloc')} ${selectedAssignApt.bloc}).`
                        : alreadyAssignedStaffCount > 0
                          ? t('alreadyAssignedExcludedHint')
                              .replace('{available}', String(availableConfiguredApartments.length))
                              .replace('{assigned}', String(alreadyAssignedStaffCount))
                          : t('configuredLotsOnlyHint')}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      {t('roleToAssignLabel')}
                    </label>
                    <select
                      value={effectiveAssignRole}
                      disabled={sortedApartments.length === 0}
                      onChange={(e) => {
                        setAssignRole(e.target.value as StaffCreatableRole);
                        setAssignFormError(null);
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-sm bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 shadow-control disabled:bg-slate-100 dark:disabled:bg-slate-800/50 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                    >
                      {assignRoleOptions.map((r) => (
                        <option key={r} value={r}>
                          {!selectedAssignAnyApt && getDelegateBlocForRole(r)
                            ? t('delegateAutoOption')
                            : trRole(r)}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                      {trRoleDesc(effectiveAssignRole)}
                    </p>
                  </div>
                </div>

                {selectedAssignUnconfiguredApt && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/70 text-xs text-rose-900 dark:text-rose-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
                      <span>
                        {t('errAptNotConfigured')
                          .replace('{num}', selectedAssignUnconfiguredApt.numero)
                          .replace('{bloc}', selectedAssignUnconfiguredApt.bloc)}
                      </span>
                    </div>
                    {onEditApartment && (
                      <button
                        type="button"
                        onClick={() => onEditApartment(selectedAssignUnconfiguredApt)}
                        className="min-h-[36px] px-3.5 rounded-lg bg-rose-700 dark:bg-rose-600 text-white text-xs font-bold hover:bg-rose-800 dark:hover:bg-rose-500 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        {t('completeAptBtn').replace(
                          '{num}',
                          selectedAssignUnconfiguredApt.numero
                        )}
                      </button>
                    )}
                  </div>
                )}

                {assignFormError && !selectedAssignUnconfiguredApt && (
                  <div
                    role="alert"
                    className="p-3.5 rounded-xl bg-red-50 dark:bg-rose-950/45 border border-red-200 dark:border-rose-800/70 text-xs text-red-900 dark:text-rose-200 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-700 dark:text-rose-400 shrink-0 mt-0.5" />
                    <span>{assignFormError}</span>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAssignPanel(false);
                      setAssignFormError(null);
                    }}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={assigning}
                    className="min-h-[42px] px-5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
                  >
                    {assigning ? t('assigningBtn') : t('assignThisProfileBtn')}
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Mobile : Cartes tactiles des responsables */}
          <div className="md:hidden space-y-2.5">
            {staffUsers.map((u) => {
              const isSuperAccount = u.role === 'super_admin';
              const isAptBoundAccount =
                typeof u.uid === 'string' && u.uid.startsWith('apt:');
              const linkedApt = apartments.find((a) => a.id === u.apartmentId);
              const linkedConfiguredApt =
                linkedApt && isApartmentConfigured(linkedApt) ? linkedApt : null;
              const rowEligibleLots = configuredApartments.filter(
                (a) =>
                  !staffByApartmentId.has(a.id) ||
                  staffByApartmentId.get(a.id)?.id === u.id
              );
              const lockedBloc = getDelegateBlocForRole(u.role);
              const scopeLabel = lockedBloc
                ? `${t('scopeBloc')} ${linkedApt?.bloc || lockedBloc}`
                : t('wholeResidence');
              const roleChoices = linkedConfiguredApt
                ? EDITABLE_ROLES.filter(
                    (r) =>
                      !getDelegateBlocForRole(r) ||
                      r === delegateRoleForBloc(linkedConfiguredApt.bloc)
                  )
                : EDITABLE_ROLES;
              return (
                <div
                  key={u.id}
                  className={`bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-control p-4 space-y-3 ${
                    !u.isActive ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#16324F] dark:text-slate-100 truncate">
                        {linkedApt?.occupantNom || u.displayName || t('managerFallback')}
                      </div>
                      <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                        ID : {u.username || u.phone || u.email}
                      </div>
                    </div>
                    {isSuperAdmin && !isSuperAccount ? (
                      <button
                        type="button"
                        disabled={savingId === u.id}
                        onClick={() =>
                          handleUpdateUser(u.id, { isActive: !u.isActive })
                        }
                        className={`text-xs font-semibold cursor-pointer ${
                          u.isActive
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {u.isActive ? t('active') : t('suspended')}
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {t('active')}
                      </span>
                    )}
                  </div>

                  {isSuperAdmin ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {!isSuperAccount ? (
                        <select
                          value={u.role}
                          disabled={savingId === u.id}
                          onChange={(e) =>
                            handleUpdateUser(u.id, {
                              role: e.target.value as UserRole,
                            })
                          }
                          className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100"
                        >
                          {roleChoices.map((r) => (
                            <option key={r} value={r}>
                              {trRole(r)}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="text-xs font-semibold text-[#16324F] dark:text-slate-200 flex items-center">
                          {trRole(u.role)} · {scopeLabel}
                        </div>
                      )}

                      <div>
                        {isAptBoundAccount && linkedApt ? (
                          <div className="min-h-[40px] px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-mono-tabular text-[#16324F] dark:text-slate-100 flex items-center justify-between gap-2">
                            <span>
                              {t('apptPrefix')} {linkedApt.numero} · {t('colBloc')}{' '}
                              {linkedApt.bloc}
                              {linkedApt.occupantNom ? ` — ${linkedApt.occupantNom}` : ''}
                            </span>
                            <span className="text-[11px] font-sans text-slate-500 dark:text-slate-400 shrink-0">
                              {t('fixedLotAccountHint')}
                            </span>
                          </div>
                        ) : (
                          <select
                            value={linkedApt ? linkedApt.id : ''}
                            disabled={
                              savingId === u.id ||
                              (rowEligibleLots.length === 0 && !linkedApt)
                            }
                            onChange={(e) =>
                              handleUpdateUser(u.id, {
                                apartmentId: e.target.value
                                  ? Number(e.target.value)
                                  : null,
                              })
                            }
                            className="w-full min-h-[40px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 font-mono-tabular disabled:bg-slate-100 dark:disabled:bg-slate-800/50"
                          >
                            <option value="">
                              {rowEligibleLots.length === 0 && !linkedApt
                                ? t('noConfiguredAptOption')
                                : t('none')}
                            </option>
                            {linkedApt && !linkedConfiguredApt && (
                              <option value={linkedApt.id}>
                                {t('apptPrefix')} {linkedApt.numero} · {t('colBloc')}{' '}
                                {linkedApt.bloc} — {t('unconfiguredAptTag')}
                              </option>
                            )}
                            {rowEligibleLots.map((a) => (
                              <option key={a.id} value={a.id}>
                                {t('apptPrefix')} {a.numero} · {t('colBloc')} {a.bloc} — {a.occupantNom}
                              </option>
                            ))}
                          </select>
                        )}
                        {linkedApt && !linkedConfiguredApt && (
                          <div className="flex items-center justify-between gap-2 mt-1">
                            <p className="text-[11px] text-amber-700 dark:text-amber-400">
                              {t('incompleteLotBadge')}
                            </p>
                            {onEditApartment && (
                              <button
                                type="button"
                                onClick={() => onEditApartment(linkedApt)}
                                className="text-[11px] font-bold text-amber-800 dark:text-amber-300 underline cursor-pointer shrink-0"
                              >
                                {t('completeAptBtn').replace('{num}', linkedApt.numero)}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      {trRole(u.role)} · {scopeLabel}
                      {linkedApt ? ` · ${t('apptPrefix')} ${linkedApt.numero}` : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop : Table légère des responsables en fonction uniquement */}
          <div className="hidden md:block bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200/70 dark:border-slate-800 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-sm">
                <thead>
                  <tr className="bg-[#0F2942] dark:bg-slate-800 text-white text-xs font-semibold">
                    <th className="py-3.5 px-4">{t('staffHeader')}</th>
                    <th className="py-3.5 px-4">{t('colRoleScope')}</th>
                    <th className="py-3.5 px-4">{t('colLinkedLot')}</th>
                    {isSuperAdmin && <th className="py-3.5 px-4 text-end">{t('colAccess')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {staffUsers.map((u) => {
                    const isSuperAccount = u.role === 'super_admin';
                    const isAptBoundAccount =
                      typeof u.uid === 'string' && u.uid.startsWith('apt:');
                    const linkedApt = apartments.find((a) => a.id === u.apartmentId);
                    const linkedConfiguredApt =
                      linkedApt && isApartmentConfigured(linkedApt)
                        ? linkedApt
                        : null;
                    const rowEligibleLots = configuredApartments.filter(
                      (a) =>
                        !staffByApartmentId.has(a.id) ||
                        staffByApartmentId.get(a.id)?.id === u.id
                    );
                    const lockedBloc = getDelegateBlocForRole(u.role);
                    const scopeLabel = lockedBloc
                      ? `${t('scopeBloc')} ${linkedApt?.bloc || lockedBloc}`
                      : t('wholeResidence');
                    const roleChoices = linkedConfiguredApt
                      ? EDITABLE_ROLES.filter(
                          (r) =>
                            !getDelegateBlocForRole(r) ||
                            r === delegateRoleForBloc(linkedConfiguredApt.bloc)
                        )
                      : EDITABLE_ROLES;
                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          !u.isActive
                            ? 'bg-slate-50/70 dark:bg-slate-800/40 opacity-65'
                            : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#16324F] dark:text-slate-100">
                            {linkedApt?.occupantNom ||
                              u.displayName ||
                              t('managerFallback')}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                            ID : {u.username || u.phone || u.email}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuperAdmin && !isSuperAccount ? (
                            <select
                              value={u.role}
                              disabled={savingId === u.id}
                              onChange={(e) =>
                                handleUpdateUser(u.id, {
                                  role: e.target.value as UserRole,
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                            >
                              {roleChoices.map((r) => (
                                <option key={r} value={r}>
                                  {trRole(r)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs font-bold text-[#16324F] dark:text-slate-100">
                              {trRole(u.role)}
                            </span>
                          )}
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-xs">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              {scopeLabel}
                            </span>{' '}
                            · {trRoleDesc(u.role)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuperAdmin ? (
                            <div className="space-y-1">
                              {isAptBoundAccount && linkedApt ? (
                                <div className="inline-flex items-center gap-2 min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-xs font-mono-tabular text-[#16324F] dark:text-slate-100">
                                  <span>
                                    {t('apptPrefix')} {linkedApt.numero} · {t('colBloc')}{' '}
                                    {linkedApt.bloc}
                                    {linkedApt.occupantNom
                                      ? ` — ${linkedApt.occupantNom}`
                                      : ''}
                                  </span>
                                </div>
                              ) : (
                                <select
                                  value={linkedApt ? linkedApt.id : ''}
                                  disabled={
                                    savingId === u.id ||
                                    (rowEligibleLots.length === 0 && !linkedApt)
                                  }
                                  onChange={(e) =>
                                    handleUpdateUser(u.id, {
                                      apartmentId: e.target.value
                                        ? Number(e.target.value)
                                        : null,
                                    })
                                  }
                                  className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 font-mono-tabular shadow-control disabled:bg-slate-100 dark:disabled:bg-slate-800/50 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                                >
                                  <option value="">
                                    {rowEligibleLots.length === 0 && !linkedApt
                                      ? t('noConfiguredAptOption')
                                      : t('none')}
                                  </option>
                                  {linkedApt && !linkedConfiguredApt && (
                                    <option value={linkedApt.id}>
                                      {t('apptPrefix')} {linkedApt.numero} · {t('colBloc')}{' '}
                                      {linkedApt.bloc} — {t('unconfiguredAptTag')}
                                    </option>
                                  )}
                                  {rowEligibleLots.map((a) => (
                                    <option key={a.id} value={a.id}>
                                      {t('apptPrefix')} {a.numero} · {t('colBloc')}{' '}
                                      {a.bloc} — {a.occupantNom}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {linkedApt && !linkedConfiguredApt && (
                                <div className="flex items-center gap-2">
                                  <p className="text-[11px] text-amber-700 dark:text-amber-400">
                                    {t('incompleteLotBadge')}
                                  </p>
                                  {onEditApartment && (
                                    <button
                                      type="button"
                                      onClick={() => onEditApartment(linkedApt)}
                                      className="text-[11px] font-bold text-amber-800 dark:text-amber-300 underline cursor-pointer"
                                    >
                                      {t('completeAptBtn').replace(
                                        '{num}',
                                        linkedApt.numero
                                      )}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs font-mono-tabular text-slate-700 dark:text-slate-300">
                              {linkedApt
                                ? `${t('apptPrefix')} ${linkedApt.numero} · ${t('colBloc')} ${linkedApt.bloc}`
                                : '—'}
                            </span>
                          )}
                        </td>
                        {isSuperAdmin && (
                          <td className="py-3.5 px-4 text-end">
                            {!isSuperAccount ? (
                              <button
                                type="button"
                                disabled={savingId === u.id}
                                onClick={() =>
                                  handleUpdateUser(u.id, { isActive: !u.isActive })
                                }
                                className={`text-xs font-semibold cursor-pointer ${
                                  u.isActive
                                    ? 'text-emerald-700 dark:text-emerald-400 hover:underline'
                                    : 'text-red-700 dark:text-rose-400 hover:underline'
                                }`}
                              >
                                {u.isActive ? t('active') : t('suspended')}
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                                {t('active')}
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Comptes appartements : masqués par défaut, affichés uniquement sur demande */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/80 dark:border-slate-800 overflow-hidden">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#16324F] dark:text-slate-100">
                  {t('aptAccountsTitle')} ({configuredOccupantUsers.length}/{occupantUsers.length})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {t('aptAccountsSub')}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <div className="relative sm:w-52">
                  <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={aptSearchQuery}
                    onChange={(e) => setAptSearchQuery(e.target.value)}
                    placeholder={t('searchAptPlaceholder')}
                    className="w-full min-h-[40px] ps-9 pe-8 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-xs text-[#16324F] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                  />
                  {aptSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setAptSearchQuery('')}
                      aria-label={t('clearLabel')}
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowApartmentAccounts((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#16324F] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                >
                  {showApartmentAccounts ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>{t('hideList')}</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>{t('showApartments')}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {(showApartmentAccounts || aptSearchQuery.trim().length > 0) && (
              <div className="border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
                <table className="w-full text-start border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-xs font-semibold border-b border-slate-200 dark:border-slate-700">
                      <th className="py-3 px-4 text-start">{t('aptAccountHeader')}</th>
                      <th className="py-3 px-4 text-start">{t('colAssignedProfile')}</th>
                      <th className="py-3 px-4 text-start">{t('detailedBalancesCol')}</th>
                      {isSuperAdmin && <th className="py-3 px-4 text-end">{t('colAccess')}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredOccupants.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isSuperAdmin ? 4 : 3}
                          className="py-6 px-4 text-center text-xs text-slate-500 dark:text-slate-400"
                        >
                          {t('noAptAccountMatch')} « {aptSearchQuery} ».
                        </td>
                      </tr>
                    ) : (
                      filteredOccupants.map((u) => {
                        const apt = apartments.find((a) => a.id === u.apartmentId);
                        const configured = Boolean(apt && isApartmentConfigured(apt));
                        const aptRoleChoices = apt
                          ? EDITABLE_ROLES.filter(
                              (r) =>
                                !getDelegateBlocForRole(r) ||
                                r === delegateRoleForBloc(apt.bloc)
                            )
                          : EDITABLE_ROLES;
                        return (
                          <tr
                            key={u.id}
                            className={
                              configured
                                ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                                : 'bg-slate-50/50 dark:bg-slate-800/35 opacity-75'
                            }
                          >
                            <td className="py-2.5 px-4">
                              <div>
                                <span className="font-semibold text-[#16324F] dark:text-slate-100 font-mono-tabular">
                                  {apt
                                    ? `${t('apptPrefix')} ${apt.numero}${apt.occupantNom ? ` · ${apt.occupantNom}` : ''}`
                                    : u.displayName}
                                </span>
                                <span className="text-xs text-slate-500 dark:text-slate-400 ms-2 font-mono-tabular">
                                  ID : {u.username}
                                </span>
                              </div>
                              {!configured && (
                                <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5">
                                  {t('incompleteLotBadge')}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-4">
                              {isSuperAdmin && configured ? (
                                <select
                                  value={u.role}
                                  disabled={savingId === u.id}
                                  onChange={(e) =>
                                    handleUpdateUser(u.id, {
                                      role: e.target.value as UserRole,
                                    })
                                  }
                                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                                >
                                  {aptRoleChoices.map((r) => (
                                    <option key={r} value={r}>
                                      {trRole(r)}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {trRole(u.role)}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4">
                              {isSuperAdmin && configured ? (
                                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={u.canViewDetailedBalances}
                                    disabled={savingId === u.id}
                                    onChange={(e) =>
                                      handleUpdateUser(u.id, {
                                        canViewDetailedBalances: e.target.checked,
                                      })
                                    }
                                    className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[#16324F] dark:accent-blue-500"
                                  />
                                  <span>
                                    {u.canViewDetailedBalances ? t('allowed') : t('byProfile')}
                                  </span>
                                </label>
                              ) : (
                                <span className="text-xs text-slate-500 dark:text-slate-400">
                                  {configured
                                    ? u.canViewDetailedBalances
                                      ? t('allowed')
                                      : t('byProfile')
                                    : '—'}
                                </span>
                              )}
                            </td>
                            {isSuperAdmin && (
                              <td className="py-2.5 px-4 text-end">
                                {configured ? (
                                  <button
                                    type="button"
                                    disabled={savingId === u.id}
                                    onClick={() =>
                                      handleUpdateUser(u.id, { isActive: !u.isActive })
                                    }
                                    className={`text-xs font-semibold cursor-pointer ${
                                      u.isActive
                                        ? 'text-emerald-700 dark:text-emerald-400 hover:underline'
                                        : 'text-red-700 dark:text-rose-400 hover:underline'
                                    }`}
                                  >
                                    {u.isActive ? t('active') : t('suspended')}
                                  </button>
                                ) : apt && onEditApartment ? (
                                  <button
                                    type="button"
                                    onClick={() => onEditApartment(apt)}
                                    className="text-xs font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                                  >
                                    {t('completeAptBtn').replace('{num}', apt.numero)}
                                  </button>
                                ) : (
                                  <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                                    {t('inactiveAccount')}
                                  </span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* VOLET 3 : GESTION DES MOTS DE PASSE */}
      {subTab === 'passwords' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F2942] dark:text-slate-100">
                {t('myPersonalPwd')}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {t('connectedAccount')} {currentUser.username || currentUser.phone || currentUser.email}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOwnPasswordModal}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-bold shadow-sm hover:bg-blue-800 dark:hover:bg-blue-500 cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-4 h-4" />
              <span>{t('changeMyPwd')}</span>
            </button>
          </div>

          {isSuperAdmin && (
            <>
              {/* Carte unique unifiée pour les mots de passe des appartements */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200/90 dark:border-slate-800 overflow-hidden">
                <div className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 py-3 text-white flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">
                    {t('aptPasswordsTitle')} ({configuredOccupantUsers.length}/{occupantUsers.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAllAptPasswords((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-sky-200 hover:text-white cursor-pointer shrink-0"
                  >
                    <span>{showAllAptPasswords ? t('hideShort') : t('showAllShort')}</span>
                    {showAllAptPasswords ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <div className="p-4 sm:p-5 space-y-4">
                  {configuredOccupantUsers.length === 0 && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/45 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-950 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                    >
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                        <span>{t('noConfiguredPwdNotice')}</span>
                      </div>
                      {onGoToApartments && (
                        <button
                          type="button"
                          onClick={onGoToApartments}
                          className="min-h-[34px] px-3 rounded-lg bg-amber-900 dark:bg-amber-600 text-white text-xs font-semibold hover:bg-amber-800 dark:hover:bg-amber-500 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {t('goToApartmentsBtn')}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="grid sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        {t('selectApt')}
                      </label>
                      <select
                        disabled={configuredOccupantUsers.length === 0}
                        value={selectedAptUserId}
                        onChange={(e) => {
                          setSelectedAptUserId(e.target.value);
                          setCustomAptPassword('');
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 text-sm font-mono-tabular shadow-control disabled:bg-slate-100 dark:disabled:bg-slate-800/50 focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                      >
                        <option value="">
                          {configuredOccupantUsers.length === 0
                            ? t('noConfiguredAptOption')
                            : t('chooseNum')}
                        </option>
                        {configuredOccupantUsers.map((u) => {
                          const apt = apartments.find((a) => a.id === u.apartmentId);
                          return (
                            <option key={u.id} value={u.id}>
                              {t('apptPrefix')} {u.username}
                              {apt?.occupantNom ? ` · ${apt.occupantNom}` : ''} ·{' '}
                              {u.mustChangePassword ? t('initialState') : t('customState')}
                            </option>
                          );
                        })}
                      </select>
                    </div>

                    {selectedAptUser && (
                      <div className="text-xs text-slate-600 dark:text-slate-400 sm:pb-2.5">
                        {t('stateHeader')} :{' '}
                        <span className="font-semibold text-[#16324F] dark:text-slate-100">
                          {selectedAptUser.mustChangePassword
                            ? `${t('initialState')} (N° ${selectedAptUser.username})`
                            : t('customState')}
                        </span>
                      </div>
                    )}
                  </div>

                  {selectedAptUser && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center gap-2.5">
                      <button
                        type="button"
                        disabled={savingId === selectedAptUser.id}
                        onClick={() => handleResetPassword(selectedAptUser)}
                        className="min-h-[42px] px-4 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-xs font-semibold hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {t('resetToNumber')} ({selectedAptUser.username})
                      </button>

                      <div className="flex-1 flex items-center gap-2 min-w-0">
                        <input
                          type="text"
                          value={customAptPassword}
                          onChange={(e) => setCustomAptPassword(e.target.value)}
                          placeholder={t('orTempPwd')}
                          className="min-w-0 flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                        />
                        <button
                          type="button"
                          disabled={
                            savingId === selectedAptUser.id ||
                            customAptPassword.trim().length < 4
                          }
                          onClick={() =>
                            handleResetPassword(selectedAptUser, customAptPassword)
                          }
                          className="shrink-0 min-h-[42px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-[#16324F] dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                        >
                          {t('setBtn')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {showAllAptPasswords && (
                  <div className="border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
                    <table className="w-full text-start border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-xs font-semibold border-b border-slate-200 dark:border-slate-700">
                          <th className="py-2.5 px-4 text-start">{t('colApt')}</th>
                          <th className="py-2.5 px-4 text-start">{t('stateHeader')}</th>
                          <th className="py-2.5 px-4 text-end">{t('colAction')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {occupantUsers.map((u) => {
                          const apt = apartments.find((a) => a.id === u.apartmentId);
                          const configured = Boolean(apt && isApartmentConfigured(apt));
                          return (
                            <tr
                              key={u.id}
                              className={
                                configured
                                  ? 'hover:bg-slate-50/70 dark:hover:bg-slate-800/50'
                                  : 'bg-slate-50/50 dark:bg-slate-800/35 opacity-75'
                              }
                            >
                              <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#16324F] dark:text-slate-100">
                                {t('apptPrefix')} {u.username}
                                {apt?.occupantNom ? ` · ${apt.occupantNom}` : ''}
                              </td>
                              <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                                {configured ? (
                                  u.mustChangePassword ? t('initialState') : t('customState')
                                ) : (
                                  <span className="text-amber-700 dark:text-amber-400">
                                    {t('incompleteLotBadge')}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 text-end">
                                {configured ? (
                                  <button
                                    type="button"
                                    disabled={savingId === u.id}
                                    onClick={() => handleResetPassword(u)}
                                    className="text-xs font-semibold text-[#16324F] dark:text-blue-400 hover:underline cursor-pointer"
                                  >
                                    {t('reset')} ({u.username})
                                  </button>
                                ) : (
                                  <span className="text-xs text-slate-400 dark:text-slate-500">
                                    {t('inactiveAccount')}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Mots de passe des responsables */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200/70 dark:border-slate-800 overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="text-sm font-bold text-[#16324F] dark:text-slate-100">
                    {t('staffPasswordsTitle')} ({staffUsers.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-start border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-xs font-semibold border-b border-slate-200 dark:border-slate-700">
                        <th className="py-3 px-4 text-start">{t('staffHeader')}</th>
                        <th className="py-3 px-4 text-start">{t('profileHeader')}</th>
                        <th className="py-3 px-4 text-start">{t('stateHeader')}</th>
                        <th className="py-3 px-4 text-end">{t('colAction')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {staffUsers.map((u) => {
                        const isSelf = u.id === currentUser.id;
                        const isEditing = editingStaffPwdId === u.id;
                        const draft = staffPasswordDrafts[u.id] || '';
                        return (
                          <tr
                            key={u.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                          >
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#16324F] dark:text-slate-100">
                                {u.displayName}
                              </div>
                              <div className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                                {u.username || u.phone || u.email}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold text-slate-700 dark:text-slate-300">
                              {trRole(u.role)}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                              {u.mustChangePassword
                                ? t('tempState')
                                : t('customState')}
                            </td>
                            <td className="py-3 px-4 text-end">
                              {isSelf ? (
                                <button
                                  type="button"
                                  onClick={onOpenOwnPasswordModal}
                                  className="text-xs font-semibold text-[#16324F] dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  {t('modifyMine')}
                                </button>
                              ) : isEditing ? (
                                <div className="inline-flex items-center gap-2 justify-end">
                                  <input
                                    type="password"
                                    minLength={6}
                                    value={draft}
                                    onChange={(e) =>
                                      setStaffPasswordDrafts((prev) => ({
                                        ...prev,
                                        [u.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="6 car. min"
                                    className="w-28 sm:w-32 min-h-[36px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950/70 text-[#16324F] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400"
                                  />
                                  <button
                                    type="button"
                                    disabled={
                                      savingId === u.id || draft.trim().length < 6
                                    }
                                    onClick={() => handleResetPassword(u, draft)}
                                    className="min-h-[36px] px-3 rounded-lg bg-[#16324F] dark:bg-blue-600 text-white text-xs font-semibold hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-45 cursor-pointer"
                                  >
                                    {t('validate')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingStaffPwdId(null)}
                                    className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                                  >
                                    {t('cancel')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setEditingStaffPwdId(u.id)}
                                  className="text-xs font-semibold text-[#16324F] dark:text-blue-400 hover:underline cursor-pointer"
                                >
                                  {t('modify')}
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function FragmentGroup({
  domain,
  domainPerms,
  localPerms,
  isSuperAdmin,
  savingRolePerm,
  onToggle,
  trRole,
  trDomain,
  trPerm,
}: {
  domain: PermissionDomain;
  domainPerms: Array<{
    key: PermissionKey;
    domain: PermissionDomain;
    label: string;
    description: string;
  }>;
  localPerms: RolePermissionsMap;
  isSuperAdmin: boolean;
  savingRolePerm: string | null;
  onToggle: (
    targetRole: (typeof EDITABLE_ROLES)[number],
    key: PermissionKey,
    nextVal: boolean
  ) => void;
  trRole: (role: UserRole) => string;
  trDomain: (domain: PermissionDomain) => string;
  trPerm: (key: PermissionKey) => { label: string; description: string };
}) {
  return (
    <>
      <tr className="bg-slate-50/95 dark:bg-slate-800/80 border-y border-slate-200/80 dark:border-slate-700/80">
        <td
          colSpan={EDITABLE_ROLES.length + 2}
          className="py-2 px-5 text-[11px] font-bold uppercase tracking-wider text-[#16324F] dark:text-slate-200"
        >
          {trDomain(domain)}
        </td>
      </tr>
      {domainPerms.map((perm) => {
        const permText = trPerm(perm.key);
        return (
          <tr
            key={perm.key}
            className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
          >
            <td className="py-3.5 px-5">
              <div className="font-semibold text-[#16324F] dark:text-slate-100">
                {permText.label}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {permText.description}
              </div>
            </td>

            <td className="py-3.5 px-3 text-center">
              <input
                type="checkbox"
                checked={true}
                disabled
                aria-label={`${permText.label} — ${trRole('super_admin')}`}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[#16324F] dark:accent-blue-500 opacity-60"
              />
            </td>

            {EDITABLE_ROLES.map((r) => {
              const checked = localPerms?.[r]?.[perm.key] ?? false;
              const busy = savingRolePerm === `${r}:${perm.key}`;
              return (
                <td key={r} className="py-3.5 px-3 text-center">
                  <label className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={!isSuperAdmin || busy}
                      onChange={(e) =>
                        onToggle(r, perm.key, e.target.checked)
                      }
                      aria-label={`${permText.label} — ${trRole(r)}`}
                      className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[#16324F] dark:accent-blue-500 cursor-pointer disabled:cursor-not-allowed"
                    />
                  </label>
                </td>
              );
            })}
          </tr>
        );
      })}
    </>
  );
}
