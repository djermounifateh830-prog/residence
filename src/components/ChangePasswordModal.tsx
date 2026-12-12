import { useState } from 'react';
import { KeyRound, X } from 'lucide-react';
import { AuthCredential, apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';

interface ChangePasswordModalProps {
  isOpen: boolean;
  authCred: AuthCredential;
  onClose: () => void;
  onSuccess: () => Promise<void>;
}

export function ChangePasswordModal({
  isOpen,
  authCred,
  onClose,
  onSuccess,
}: ChangePasswordModalProps) {
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError(t('pwdMismatch'));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await apiRequest(authCred, '/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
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
      aria-label="Changer mon mot de passe"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-full sm:max-w-md max-h-[90dvh] bg-white dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-t-3xl sm:rounded-2xl shadow-elevated-modal flex flex-col overflow-hidden animate-panel-enter"
      >
        <div className="shrink-0 bg-[#16324F] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-5 pt-2.5 pb-3.5 sm:py-3.5 text-white shadow-sm">
          <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base sm:text-lg font-bold tracking-tight text-white flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-sky-300 shrink-0" />
              <span>{t('changeMyPwd')}</span>
            </h2>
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

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-5 py-4 space-y-3.5 bg-white dark:bg-slate-900">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 dark:bg-rose-950/50 border border-red-200 dark:border-rose-800/70 text-red-800 dark:text-rose-200 text-xs sm:text-sm">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('currentPwd')}
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('newPwd')}
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('confirmNewPwd')}
            </label>
            <input
              type="password"
              required
              minLength={4}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 shadow-control focus:outline-none focus:border-[#16324F] dark:focus:border-blue-400 focus:ring-2 focus:ring-[#16324F]/15 dark:focus:ring-blue-400/20"
            />
          </div>
        </div>

        <div className="shrink-0 px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium shadow-control hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex-1 sm:flex-none min-h-[44px] px-6 rounded-xl bg-[#16324F] dark:bg-blue-600 text-white text-sm font-semibold shadow-sm hover:bg-[#1E4266] dark:hover:bg-blue-500 disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            {saving ? t('saving') : t('save')}
          </button>
        </div>
      </form>
    </div>
  );
}
