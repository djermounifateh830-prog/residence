import { useCallback, useEffect, useMemo, useState } from 'react';
import {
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

interface UsersRolesViewProps {
  currentUser: AppUser;
  authCred: AuthCredential;
  apartments: Apartment[];
  rolePermissions: RolePermissionsMap;
  onChanged: () => Promise<void>;
  onOpenOwnPasswordModal: () => void;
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

  // Attribution de profil à un appartement existant (pas de création de compte)
  const [showAssignPanel, setShowAssignPanel] = useState(false);
  const [assignAptId, setAssignAptId] = useState<string>('');
  const [assignRole, setAssignRole] = useState<StaffCreatableRole>('tresorier');
  const [assignBloc, setAssignBloc] = useState<'' | 'A' | 'B' | 'C'>('');
  const [assigning, setAssigning] = useState(false);

  // Gestion des mots de passe
  const [selectedAptUserId, setSelectedAptUserId] = useState<string>('');
  const [customAptPassword, setCustomAptPassword] = useState('');
  const [staffPasswordDrafts, setStaffPasswordDrafts] = useState<
    Record<number, string>
  >({});
  const [editingStaffPwdId, setEditingStaffPwdId] = useState<number | null>(null);
  const [showAllAptPasswords, setShowAllAptPasswords] = useState(false);

  useEffect(() => {
    setLocalPerms(rolePermissions);
  }, [rolePermissions]);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ users: AppUser[] }>(
        authCred,
        '/api/users'
      );
      setUsersList(data.users);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  }, [authCred]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const staffUsers = useMemo(
    () =>
      usersList
        .filter((u) => u.role !== 'occupant')
        .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.id - b.id),
    [usersList]
  );

  const occupantUsers = useMemo(
    () =>
      usersList
        .filter((u) => u.role === 'occupant')
        .sort((a, b) =>
          (a.username || a.displayName).localeCompare(
            b.username || b.displayName,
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
      const apt = apartments.find((a) => a.id === u.apartmentId);
      return (
        (u.username || '').toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q) ||
        (apt
          ? `${apt.numero} ${apt.occupantNom} bloc ${apt.bloc}`
              .toLowerCase()
              .includes(q)
          : false)
      );
    });
  }, [occupantUsers, aptSearchQuery, apartments]);

  const sortedApartments = useMemo(
    () =>
      [...apartments].sort((a, b) =>
        a.numero.localeCompare(b.numero, 'fr', { numeric: true, sensitivity: 'base' })
      ),
    [apartments]
  );

  const selectedAptUser = useMemo(
    () =>
      occupantUsers.find((u) => String(u.id) === selectedAptUserId) || null,
    [occupantUsers, selectedAptUserId]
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
    if (!assignAptId) {
      setError('Veuillez choisir un appartement dans la liste.');
      return;
    }
    setAssigning(true);
    setError(null);
    setSuccessMsg(null);
    const forcedBloc = getDelegateBlocForRole(assignRole);
    try {
      await apiRequest(authCred, '/api/users/assign-apartment', {
        method: 'POST',
        body: JSON.stringify({
          apartmentId: Number(assignAptId),
          role: assignRole,
          blocReferent:
            forcedBloc ?? (assignRole === 'admin' && assignBloc ? assignBloc : null),
        }),
      });
      const chosenApt = apartments.find((a) => String(a.id) === assignAptId);
      setAssignAptId('');
      setAssignBloc('');
      setShowAssignPanel(false);
      await loadUsers();
      await onChanged();
      setSuccessMsg(
        chosenApt
          ? `${trRole(assignRole)} · ${t('apptPrefix')} ${chosenApt.numero}`
          : trRole(assignRole)
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Attribution impossible.');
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
      <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 p-8 text-center text-sm text-slate-500">
        {t('loadingUsers')}
      </div>
    );
  }

  const isSuperAdmin = currentUser.role === 'super_admin';
  const forcedAssignBloc = getDelegateBlocForRole(assignRole);
  const selectedAssignApt =
    apartments.find((a) => String(a.id) === assignAptId) || null;

  return (
    <div className="space-y-5">
      {/* Navigation interne sobre en 3 volets */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white rounded-2xl shadow-control border border-slate-200/80 p-2.5">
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
                }}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#16324F] text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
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
            onClick={() => setShowAssignPanel((prev) => !prev)}
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#16324F] text-white text-xs font-semibold shadow-sm hover:bg-[#1E4266] transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
            className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('defaultBtn')}</span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm shadow-control"
        >
          {error}
        </div>
      )}
      {successMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm shadow-control">
          {successMsg}
        </div>
      )}

      {/* VOLET 1 : DÉFINITION DES DROITS PAR PROFIL */}
      {subTab === 'rights' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-600 px-1">
            {t('rolesSeparationDesc')}
          </p>

          {/* Desktop : Tableau complet des 8 profils groupé par domaine */}
          <div className="hidden lg:block bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-sm">
                <thead>
                  <tr className="bg-[#16324F] text-white text-xs font-semibold">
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
            <div className="px-5 py-3 bg-slate-50/70 border-t border-slate-100 text-xs text-slate-500">
              {t('delegatesScopeNote')}
            </div>
          </div>

          {/* Mobile / Tablette : Cartes par profil groupées par domaine */}
          <div className="lg:hidden space-y-3">
            {EDITABLE_ROLES.map((r) => (
              <div
                key={r}
                className="bg-white rounded-2xl shadow-control border border-slate-200/80 overflow-hidden"
              >
                <div className="bg-[#16324F] px-4 py-3 text-white">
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
                        <div className="bg-slate-50 px-4 py-2 text-[11px] font-bold uppercase tracking-wide text-[#16324F] border-y border-slate-200/70">
                          {trDomain(domain)}
                        </div>
                        <div className="divide-y divide-slate-100">
                          {domainPerms.map((perm) => {
                            const checked = localPerms[r]?.[perm.key] ?? false;
                            const busy = savingRolePerm === `${r}:${perm.key}`;
                            const permTxt = trPerm(perm.key);
                            return (
                              <label
                                key={perm.key}
                                className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#16324F]">
                                    {permTxt.label}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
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
                                  className="w-5 h-5 rounded border-slate-300 accent-[#16324F] shrink-0"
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
          {showAssignPanel && isSuperAdmin && (
            <form
              onSubmit={handleAssignApartmentRole}
              className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/80 overflow-hidden"
            >
              <div className="bg-[#16324F] px-5 py-3.5 text-white flex items-center justify-between">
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
                  onClick={() => setShowAssignPanel(false)}
                  className="text-sky-100 hover:text-white cursor-pointer"
                  aria-label={t('close')}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('aptInListLabel')}
                    </label>
                    <select
                      required
                      value={assignAptId}
                      onChange={(e) => setAssignAptId(e.target.value)}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F]"
                    >
                      <option value="">{t('chooseApt')}</option>
                      {sortedApartments.map((a) => {
                        const existingUser = usersList.find(
                          (u) => u.role !== 'super_admin' && u.apartmentId === a.id
                        );
                        const roleTag =
                          existingUser && existingUser.role !== 'occupant'
                            ? ` · ${trRole(existingUser.role)}`
                            : '';
                        return (
                          <option key={a.id} value={a.id}>
                            {t('apptPrefix')} {a.numero} ({t('colBloc')} {a.bloc})
                            {a.occupantNom ? ` — ${a.occupantNom}` : ''}
                            {roleTag}
                          </option>
                        );
                      })}
                    </select>
                    {selectedAssignApt && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        {t('personalLotProtected')} ({t('apptPrefix')} {selectedAssignApt.numero} · {t('colBloc')} {selectedAssignApt.bloc}).
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('roleToAssignLabel')}
                    </label>
                    <select
                      value={assignRole}
                      onChange={(e) => {
                        const nextR = e.target.value as StaffCreatableRole;
                        setAssignRole(nextR);
                        const autoBloc = getDelegateBlocForRole(nextR);
                        setAssignBloc(autoBloc ?? '');
                      }}
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white shadow-control focus:outline-none focus:border-[#16324F]"
                    >
                      {STAFF_CREATABLE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {trRole(r)}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {trRoleDesc(assignRole)}
                    </p>
                  </div>
                </div>

                {assignRole === 'admin' && (
                  <div className="sm:w-1/2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('blocRefOpt')}
                    </label>
                    <select
                      value={assignBloc}
                      onChange={(e) =>
                        setAssignBloc(e.target.value as '' | 'A' | 'B' | 'C')
                      }
                      className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm bg-white shadow-control focus:outline-none focus:border-[#16324F]"
                    >
                      <option value="">{t('wholeResidence')}</option>
                      <option value="A">{t('colBloc')} A</option>
                      <option value="B">{t('colBloc')} B</option>
                      <option value="C">{t('colBloc')} C</option>
                    </select>
                  </div>
                )}

                {forcedAssignBloc &&
                  selectedAssignApt &&
                  selectedAssignApt.bloc !== forcedAssignBloc && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                      {t('apptPrefix')} {selectedAssignApt.numero} ({t('colBloc')} {selectedAssignApt.bloc}) → {trRole(assignRole)} ({t('colBloc')} {forcedAssignBloc})
                    </div>
                  )}

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setShowAssignPanel(false)}
                    className="min-h-[40px] px-4 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="submit"
                    disabled={assigning || !assignAptId}
                    className="min-h-[40px] px-5 rounded-xl bg-[#16324F] text-white text-xs font-semibold hover:bg-[#1E4266] disabled:opacity-50 cursor-pointer"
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
              const lockedBloc = getDelegateBlocForRole(u.role);
              const linkedApt = apartments.find((a) => a.id === u.apartmentId);
              return (
                <div
                  key={u.id}
                  className={`bg-white rounded-2xl border border-slate-200/80 shadow-control p-4 space-y-3 ${
                    !u.isActive ? 'opacity-65' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#16324F] truncate">
                        {linkedApt
                          ? `${t('apptPrefix')} ${linkedApt.numero}${linkedApt.occupantNom ? ` · ${linkedApt.occupantNom}` : ''}`
                          : u.displayName || t('managerFallback')}
                      </div>
                      <div className="text-xs font-mono-tabular text-slate-500">
                        {u.username || u.phone || u.email}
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
                          u.isActive ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {u.isActive ? t('active') : t('suspended')}
                      </button>
                    ) : (
                      <span className="text-xs font-semibold text-emerald-700">
                        {t('active')}
                      </span>
                    )}
                  </div>

                  {isSuperAdmin && !isSuperAccount ? (
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={u.role}
                        disabled={savingId === u.id}
                        onChange={(e) =>
                          handleUpdateUser(u.id, {
                            role: e.target.value as UserRole,
                          })
                        }
                        className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 text-xs font-medium bg-white"
                      >
                        {EDITABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {trRole(r)}
                          </option>
                        ))}
                      </select>

                      <select
                        value={lockedBloc ?? (u.blocReferent ?? '')}
                        disabled={savingId === u.id || Boolean(lockedBloc)}
                        onChange={(e) =>
                          handleUpdateUser(u.id, {
                            blocReferent: e.target.value
                              ? (e.target.value as 'A' | 'B' | 'C')
                              : null,
                          })
                        }
                        className="min-h-[40px] px-2.5 rounded-xl border border-slate-200 text-xs bg-white disabled:bg-slate-100"
                      >
                        <option value="">{t('allBlocs')}</option>
                        <option value="A">{t('colBloc')} A</option>
                        <option value="B">{t('colBloc')} B</option>
                        <option value="C">{t('colBloc')} C</option>
                      </select>
                    </div>
                  ) : (
                    <div className="text-xs font-semibold text-slate-700">
                      {trRole(u.role)}
                      {u.blocReferent ? ` · ${t('colBloc')} ${u.blocReferent}` : ''}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop : Table légère des responsables en fonction uniquement */}
          <div className="hidden md:block bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-start border-collapse text-sm">
                <thead>
                  <tr className="bg-[#16324F] text-white text-xs font-semibold">
                    <th className="py-3.5 px-4">{t('colAccountApt')}</th>
                    <th className="py-3.5 px-4">{t('colAssignedProfile')}</th>
                    <th className="py-3.5 px-4">{t('colBlocScope')}</th>
                    <th className="py-3.5 px-4">{t('colPersonalLot')}</th>
                    {isSuperAdmin && <th className="py-3.5 px-4 text-end">{t('colAccess')}</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffUsers.map((u) => {
                    const isSuperAccount = u.role === 'super_admin';
                    const lockedBloc = getDelegateBlocForRole(u.role);
                    const linkedApt = apartments.find((a) => a.id === u.apartmentId);
                    return (
                      <tr
                        key={u.id}
                        className={`transition-colors ${
                          !u.isActive
                            ? 'bg-slate-50/70 opacity-65'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#16324F]">
                            {linkedApt
                              ? `${t('apptPrefix')} ${linkedApt.numero}${linkedApt.occupantNom ? ` · ${linkedApt.occupantNom}` : ''}`
                              : u.displayName || t('managerFallback')}
                          </div>
                          <div className="text-xs font-mono-tabular text-slate-500">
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
                              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium bg-white shadow-control focus:outline-none focus:border-[#16324F]"
                            >
                              {EDITABLE_ROLES.map((r) => (
                                <option key={r} value={r}>
                                  {trRole(r)}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs font-bold text-[#16324F]">
                              {trRole(u.role)}
                            </span>
                          )}
                          <div className="text-[11px] text-slate-500 mt-1 max-w-xs">
                            {trRoleDesc(u.role)}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuperAdmin ? (
                            <select
                              value={lockedBloc ?? (u.blocReferent ?? '')}
                              disabled={savingId === u.id || Boolean(lockedBloc)}
                              onChange={(e) =>
                                handleUpdateUser(u.id, {
                                  blocReferent: e.target.value
                                    ? (e.target.value as 'A' | 'B' | 'C')
                                    : null,
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs bg-white shadow-control disabled:bg-slate-100 focus:outline-none focus:border-[#16324F]"
                            >
                              <option value="">{t('none')}</option>
                              <option value="A">{t('colBloc')} A</option>
                              <option value="B">{t('colBloc')} B</option>
                              <option value="C">{t('colBloc')} C</option>
                            </select>
                          ) : (
                            <span className="text-xs text-slate-700">
                              {u.blocReferent ? `${t('colBloc')} ${u.blocReferent}` : '—'}
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          {isSuperAdmin ? (
                            <select
                              value={u.apartmentId ?? ''}
                              disabled={savingId === u.id}
                              onChange={(e) =>
                                handleUpdateUser(u.id, {
                                  apartmentId: e.target.value
                                    ? Number(e.target.value)
                                    : null,
                                })
                              }
                              className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs bg-white font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F]"
                            >
                              <option value="">{t('none')}</option>
                              {apartments.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {t('apptPrefix')} {a.numero} ({t('colBloc')} {a.bloc})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className="text-xs font-mono-tabular text-slate-700">
                              {apartments.find((a) => a.id === u.apartmentId)
                                ?.numero || '—'}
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
                                    ? 'text-emerald-700 hover:underline'
                                    : 'text-red-700 hover:underline'
                                }`}
                              >
                                {u.isActive ? t('active') : t('suspended')}
                              </button>
                            ) : (
                              <span className="text-xs font-semibold text-emerald-700">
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
          <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 overflow-hidden">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#16324F]">
                  {t('aptAccountsTitle')} ({occupantUsers.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {t('aptAccountsSub')}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <div className="relative sm:w-52">
                  <Search className="w-4 h-4 text-slate-400 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={aptSearchQuery}
                    onChange={(e) => setAptSearchQuery(e.target.value)}
                    placeholder={t('searchAptPlaceholder')}
                    className="w-full min-h-[40px] ps-9 pe-8 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:bg-white focus:outline-none focus:border-[#16324F]"
                  />
                  {aptSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setAptSearchQuery('')}
                      aria-label={t('clearLabel')}
                      className="absolute end-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowApartmentAccounts((prev) => !prev)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#16324F] hover:bg-slate-50 cursor-pointer whitespace-nowrap"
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
              <div className="border-t border-slate-100 overflow-x-auto">
                <table className="w-full text-start border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 text-slate-600 text-xs font-semibold border-b border-slate-200">
                      <th className="py-3 px-4 text-start">{t('aptAccountHeader')}</th>
                      <th className="py-3 px-4 text-start">{t('colAssignedProfile')}</th>
                      <th className="py-3 px-4 text-start">{t('detailedBalancesCol')}</th>
                      {isSuperAdmin && <th className="py-3 px-4 text-end">{t('colAccess')}</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredOccupants.length === 0 ? (
                      <tr>
                        <td
                          colSpan={isSuperAdmin ? 4 : 3}
                          className="py-6 px-4 text-center text-xs text-slate-500"
                        >
                          {t('noAptAccountMatch')} « {aptSearchQuery} ».
                        </td>
                      </tr>
                    ) : (
                      filteredOccupants.map((u) => (
                        <tr key={u.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-4">
                            <span className="font-semibold text-[#16324F] font-mono-tabular">
                              {u.displayName}
                            </span>
                            <span className="text-xs text-slate-500 ms-2 font-mono-tabular">
                              ID : {u.username}
                            </span>
                          </td>
                          <td className="py-2.5 px-4">
                            {isSuperAdmin ? (
                              <select
                                value={u.role}
                                disabled={savingId === u.id}
                                onChange={(e) =>
                                  handleUpdateUser(u.id, {
                                    role: e.target.value as UserRole,
                                  })
                                }
                                className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#16324F]"
                              >
                                {EDITABLE_ROLES.map((r) => (
                                  <option key={r} value={r}>
                                    {trRole(r)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-xs">{trRole(u.role)}</span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {isSuperAdmin ? (
                              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={u.canViewDetailedBalances}
                                  disabled={savingId === u.id}
                                  onChange={(e) =>
                                    handleUpdateUser(u.id, {
                                      canViewDetailedBalances: e.target.checked,
                                    })
                                  }
                                  className="w-4 h-4 rounded border-slate-300 accent-[#16324F]"
                                />
                                <span>
                                  {u.canViewDetailedBalances ? t('allowed') : t('byProfile')}
                                </span>
                              </label>
                            ) : (
                              <span className="text-xs text-slate-600">
                                {u.canViewDetailedBalances ? t('allowed') : t('byProfile')}
                              </span>
                            )}
                          </td>
                          {isSuperAdmin && (
                            <td className="py-2.5 px-4 text-end">
                              <button
                                type="button"
                                disabled={savingId === u.id}
                                onClick={() =>
                                  handleUpdateUser(u.id, { isActive: !u.isActive })
                                }
                                className={`text-xs font-semibold cursor-pointer ${
                                  u.isActive
                                    ? 'text-emerald-700 hover:underline'
                                    : 'text-red-700 hover:underline'
                                }`}
                              >
                                {u.isActive ? t('active') : t('suspended')}
                              </button>
                            </td>
                          )}
                        </tr>
                      ))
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
          <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#16324F]">
                {t('myPersonalPwd')}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {t('connectedAccount')} {currentUser.username || currentUser.phone || currentUser.email}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenOwnPasswordModal}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 rounded-xl bg-[#16324F] text-white text-xs font-semibold shadow-sm hover:bg-[#1E4266] cursor-pointer whitespace-nowrap shrink-0"
            >
              <KeyRound className="w-4 h-4" />
              <span>{t('changeMyPwd')}</span>
            </button>
          </div>

          {isSuperAdmin && (
            <>
              {/* Carte unique unifiée pour les mots de passe des appartements */}
              <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
                <div className="bg-[#16324F] px-4 sm:px-5 py-3 text-white flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">
                    {t('aptPasswordsTitle')} ({occupantUsers.length})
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
                  <div className="grid sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t('selectApt')}
                      </label>
                      <select
                        value={selectedAptUserId}
                        onChange={(e) => {
                          setSelectedAptUserId(e.target.value);
                          setCustomAptPassword('');
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-white text-sm font-mono-tabular shadow-control focus:outline-none focus:border-[#16324F]"
                      >
                        <option value="">{t('chooseNum')}</option>
                        {occupantUsers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {t('apptPrefix')} {u.username} ·{' '}
                            {u.mustChangePassword ? t('initialState') : t('customState')}
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedAptUser && (
                      <div className="text-xs text-slate-600 sm:pb-2.5">
                        {t('stateHeader')} :{' '}
                        <span className="font-semibold text-[#16324F]">
                          {selectedAptUser.mustChangePassword
                            ? `${t('initialState')} (N° ${selectedAptUser.username})`
                            : t('customState')}
                        </span>
                      </div>
                    )}
                  </div>

                  {selectedAptUser && (
                    <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center gap-2.5">
                      <button
                        type="button"
                        disabled={savingId === selectedAptUser.id}
                        onClick={() => handleResetPassword(selectedAptUser)}
                        className="min-h-[42px] px-4 rounded-xl bg-[#16324F] text-white text-xs font-semibold hover:bg-[#1E4266] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {t('resetToNumber')} ({selectedAptUser.username})
                      </button>

                      <div className="flex-1 flex items-center gap-2 min-w-0">
                        <input
                          type="text"
                          value={customAptPassword}
                          onChange={(e) => setCustomAptPassword(e.target.value)}
                          placeholder={t('orTempPwd')}
                          className="min-w-0 flex-1 min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs shadow-control focus:outline-none focus:border-[#16324F]"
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
                          className="shrink-0 min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-[#16324F] hover:bg-slate-50 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                        >
                          {t('setBtn')}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {showAllAptPasswords && (
                  <div className="border-t border-slate-100 overflow-x-auto">
                    <table className="w-full text-start border-collapse text-sm">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 text-xs font-semibold border-b border-slate-200">
                          <th className="py-2.5 px-4 text-start">{t('colApt')}</th>
                          <th className="py-2.5 px-4 text-start">{t('stateHeader')}</th>
                          <th className="py-2.5 px-4 text-end">{t('colAction')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {occupantUsers.map((u) => (
                          <tr key={u.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-4 font-mono-tabular font-semibold text-[#16324F]">
                              {t('apptPrefix')} {u.username}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-slate-600">
                              {u.mustChangePassword ? t('initialState') : t('customState')}
                            </td>
                            <td className="py-2.5 px-4 text-end">
                              <button
                                type="button"
                                disabled={savingId === u.id}
                                onClick={() => handleResetPassword(u)}
                                className="text-xs font-semibold text-[#16324F] hover:underline cursor-pointer"
                              >
                                {t('reset')} ({u.username})
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Mots de passe des responsables */}
              <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 overflow-hidden">
                <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-[#16324F]">
                    {t('staffPasswordsTitle')} ({staffUsers.length})
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-start border-collapse text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 text-xs font-semibold border-b border-slate-200">
                        <th className="py-3 px-4 text-start">{t('staffHeader')}</th>
                        <th className="py-3 px-4 text-start">{t('profileHeader')}</th>
                        <th className="py-3 px-4 text-start">{t('stateHeader')}</th>
                        <th className="py-3 px-4 text-end">{t('colAction')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {staffUsers.map((u) => {
                        const isSelf = u.id === currentUser.id;
                        const isEditing = editingStaffPwdId === u.id;
                        const draft = staffPasswordDrafts[u.id] || '';
                        return (
                          <tr key={u.id} className="hover:bg-slate-50/70">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#16324F]">
                                {u.displayName}
                              </div>
                              <div className="text-xs font-mono-tabular text-slate-500">
                                {u.username || u.phone || u.email}
                              </div>
                            </td>
                            <td className="py-3 px-4 text-xs font-semibold text-slate-700">
                              {trRole(u.role)}
                            </td>
                            <td className="py-3 px-4 text-xs text-slate-600">
                              {u.mustChangePassword
                                ? t('tempState')
                                : t('customState')}
                            </td>
                            <td className="py-3 px-4 text-end">
                              {isSelf ? (
                                <button
                                  type="button"
                                  onClick={onOpenOwnPasswordModal}
                                  className="text-xs font-semibold text-[#16324F] hover:underline cursor-pointer"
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
                                    className="w-28 sm:w-32 min-h-[36px] px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#16324F]"
                                  />
                                  <button
                                    type="button"
                                    disabled={
                                      savingId === u.id || draft.trim().length < 6
                                    }
                                    onClick={() => handleResetPassword(u, draft)}
                                    className="min-h-[36px] px-3 rounded-lg bg-[#16324F] text-white text-xs font-semibold disabled:opacity-45 cursor-pointer"
                                  >
                                    {t('validate')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingStaffPwdId(null)}
                                    className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                                  >
                                    {t('cancel')}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setEditingStaffPwdId(u.id)}
                                  className="text-xs font-semibold text-[#16324F] hover:underline cursor-pointer"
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
      <tr className="bg-slate-50/95 border-y border-slate-200/80">
        <td
          colSpan={EDITABLE_ROLES.length + 2}
          className="py-2 px-5 text-[11px] font-bold uppercase tracking-wider text-[#16324F]"
        >
          {trDomain(domain)}
        </td>
      </tr>
      {domainPerms.map((perm) => {
        const permText = trPerm(perm.key);
        return (
          <tr
            key={perm.key}
            className="border-b border-slate-100 hover:bg-slate-50/70 transition-colors"
          >
            <td className="py-3.5 px-5">
              <div className="font-semibold text-[#16324F]">{permText.label}</div>
              <div className="text-xs text-slate-500 mt-0.5">
                {permText.description}
              </div>
            </td>

            <td className="py-3.5 px-3 text-center">
              <input
                type="checkbox"
                checked={true}
                disabled
                aria-label={`${permText.label} — ${trRole('super_admin')}`}
                className="w-4 h-4 rounded border-slate-300 accent-[#16324F] opacity-60"
              />
            </td>

            {EDITABLE_ROLES.map((r) => {
              const checked = localPerms[r]?.[perm.key] ?? false;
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
                      className="w-4 h-4 rounded border-slate-300 accent-[#16324F] cursor-pointer disabled:cursor-not-allowed"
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
