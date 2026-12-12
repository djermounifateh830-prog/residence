import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Building2, KeyRound, Lock, Phone, ShieldCheck } from 'lucide-react';
import { auth, googleAuthProvider } from '../lib/firebase';
import { publicPost } from '../lib/api';
import { BlocRange, detectBlocFromNumero } from '../lib/residence';
import { useI18n } from '../lib/i18n';
import { AppUser } from '../types';

interface AuthGateProps {
  onSessionLogin: (token: string, user: AppUser) => void;
}

export function AuthGate({ onSessionLogin }: AuthGateProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [superAdminExists, setSuperAdminExists] = useState(true);
  const [installCodeRequired, setInstallCodeRequired] = useState(false);
  const [blocRanges, setBlocRanges] = useState<BlocRange[]>([]);

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [saPhone, setSaPhone] = useState('');
  const [saName, setSaName] = useState('');
  const [saPassword, setSaPassword] = useState('');
  const [installCode, setInstallCode] = useState('');
  const [rememberMe, setRememberMe] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.superAdminExists === 'boolean') {
          setSuperAdminExists(data.superAdminExists);
          if (!data.superAdminExists) {
            setMode('bootstrap');
          }
        }
        if (typeof data.installCodeRequired === 'boolean') {
          setInstallCodeRequired(data.installCodeRequired);
        }
        if (Array.isArray(data.blocRanges)) {
          setBlocRanges(data.blocRanges);
        }
      })
      .catch(() => {
        // default login mode
      });
  }, []);

  const handleCredentialsLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await publicPost<{ token: string; user: AppUser }>(
        '/api/auth/login',
        { identifier, password, rememberMe }
      );
      onSessionLogin(res.token, res.user);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Identifiant ou mot de passe incorrect.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBootstrapSuperAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await publicPost<{ token: string; user: AppUser }>(
        '/api/auth/bootstrap-superadmin',
        {
          phone: saPhone,
          displayName: saName,
          password: saPassword,
          installCode,
          rememberMe,
        }
      );
      onSessionLogin(res.token, res.user);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de créer le Super Admin.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de finaliser la connexion Google.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-65px)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6 shadow-control">
        <div className="flex items-center gap-3 text-slate-700 dark:text-slate-300">
          <div className="w-11 h-11 rounded-xl bg-[#0F2942] dark:bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {t('coproSub')}
              {blocRanges.some((r) => r.count > 0)
                ? ` · ${blocRanges.reduce((s, r) => s + r.count, 0)} ${t('lotsUnit')}`
                : ''}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0F2942] dark:text-slate-50 tracking-tight text-balance">
              {t('authTitle')}
            </h1>
          </div>
        </div>

        {!superAdminExists && (
          <div className="flex p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode('bootstrap');
                setError(null);
              }}
              className={`flex-1 min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'bootstrap'
                  ? 'bg-white dark:bg-slate-950 text-[#16324F] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t('firstStartTab')}
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`flex-1 min-h-[40px] px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-950 text-[#16324F] dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {t('loginTab')}
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-800 dark:text-rose-200 text-sm"
          >
            {error}
          </div>
        )}

        {mode === 'bootstrap' && !superAdminExists ? (
          <form onSubmit={handleBootstrapSuperAdmin} className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/75 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {t('noSuperAdminNotice')}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('phoneSuperAdminLabel')}
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="tel"
                  autoComplete="tel"
                  required
                  value={saPhone}
                  onChange={(e) => setSaPhone(e.target.value)}
                  placeholder="0550123456"
                  className="w-full min-h-[44px] ps-10 pe-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('fullNameLabel')}
              </label>
              <input
                type="text"
                autoComplete="name"
                value={saName}
                onChange={(e) => setSaName(e.target.value)}
                placeholder={t('fullNamePlaceholder')}
                className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('pwdMin6Label')}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={saPassword}
                  onChange={(e) => setSaPassword(e.target.value)}
                  placeholder={t('strongPwdPlaceholder')}
                  className="w-full min-h-[44px] ps-10 pe-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
                />
              </div>
            </div>

            {installCodeRequired && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {t('secretInstallCode')}
                </label>
                <input
                  type="password"
                  required
                  value={installCode}
                  onChange={(e) => setInstallCode(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            <label className="flex items-center gap-3 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/75 border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-5 h-5 rounded border-slate-300 dark:border-slate-600 accent-blue-700 dark:accent-blue-500 shrink-0 cursor-pointer"
              />
              <span className="text-xs leading-tight">
                <strong className="block text-[#0F2942] dark:text-slate-100 font-bold">
                  {t('stayConnectedLabel')}
                </strong>
                <span className="text-slate-600 dark:text-slate-400">
                  {t('stayConnectedHint')}
                </span>
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-blue-700 dark:bg-blue-600 text-white font-semibold text-sm hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
            >
              {loading ? t('creating') : t('createSuperAdmin')}
            </button>
          </form>
        ) : (
          <form onSubmit={handleCredentialsLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('identifierLabel')}
              </label>
              <input
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={t('identifierPlaceholder')}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono-tabular focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
              />
              {detectBlocFromNumero(identifier, blocRanges) && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-1">
                  {t('apptPrefix')} {identifier.trim()} · {t('colBloc')}{' '}
                  {detectBlocFromNumero(identifier, blocRanges)} · {t('autoDetectedBloc')}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                {t('passwordLabel')}
              </label>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t('passwordPlaceholder')}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-700 dark:focus:border-blue-400"
              />
            </div>

            <label className="flex items-center gap-3 min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/75 border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-100/80 dark:hover:bg-slate-800 transition-colors">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="w-5 h-5 rounded border-slate-300 dark:border-slate-600 accent-blue-700 dark:accent-blue-500 shrink-0 cursor-pointer"
              />
              <span className="text-xs leading-tight">
                <strong className="block text-[#0F2942] dark:text-slate-100 font-bold">
                  {t('stayConnectedLabel')}
                </strong>
                <span className="text-slate-600 dark:text-slate-400">
                  {t('stayConnectedHint')}
                </span>
              </span>
            </label>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/75 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed space-y-1">
              <p>{t('loginHintResident')}</p>
              <p>{t('loginHintStaff')}</p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] px-6 py-3 rounded-xl bg-blue-700 dark:bg-blue-600 text-white font-semibold text-sm hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-60 cursor-pointer"
            >
              {loading ? t('connectingBtn') : t('connectBtn')}
            </button>
          </form>
        )}

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
              {t('mutualControl')}
            </span>
            <span className="inline-flex items-center gap-1">
              <Lock className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
              {t('protectedAccess')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="min-h-[40px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            {t('googleLoginOpt')}
          </button>
        </div>
      </div>
    </div>
  );
}
