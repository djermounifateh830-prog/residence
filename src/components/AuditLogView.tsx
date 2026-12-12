import { useEffect, useState } from 'react';
import { AuditLogEntry } from '../types';
import { AuthCredential, apiRequest } from '../lib/api';
import { useI18n } from '../lib/i18n';

interface AuditLogViewProps {
  authCred: AuthCredential;
}

export function AuditLogView({ authCred }: AuditLogViewProps) {
  const { t, lang } = useI18n();
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiRequest<{ logs: AuditLogEntry[] }>(
          authCred,
          '/api/audit-logs'
        );
        setLogs(data.logs);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Erreur chargement.');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [authCred]);

  if (loading) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-elevated-table border border-slate-200 dark:border-slate-800 p-8 text-center text-sm font-medium text-slate-700 dark:text-slate-300">
        {t('loadingAudit')}
      </div>
    );
  }

  const localeTag = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-GB' : 'fr-FR';

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-control border border-slate-200/90 dark:border-slate-800 overflow-hidden">
      <div className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 sm:px-6 py-4 text-white">
        <h2 className="text-base sm:text-lg font-bold">
          {t('auditTitle')}
        </h2>
        <p className="text-xs text-slate-200 dark:text-slate-300 mt-0.5">
          {t('auditSub')}
        </p>
      </div>

      {error && (
        <div className="m-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800/70 text-rose-900 dark:text-rose-200 text-sm font-medium">
          {error}
        </div>
      )}

      {logs.length === 0 ? (
        <div className="p-6 text-sm text-slate-600 dark:text-slate-400 font-medium">
          {t('noAuditYet')}
        </div>
      ) : (
        <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
            >
              <div className="min-w-0">
                <p className="font-semibold text-[#0F2942] dark:text-slate-100 break-words">
                  {entry.details}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                  {entry.actorEmail} · {entry.action}
                </p>
              </div>
              <time className="text-xs font-mono-tabular font-medium text-slate-600 dark:text-slate-400 shrink-0">
                {new Date(entry.createdAt).toLocaleString(localeTag)}
              </time>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
