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
      <div className="bg-white rounded-2xl shadow-elevated-table border border-slate-200/70 p-8 text-center text-sm text-slate-500">
        {t('loadingAudit')}
      </div>
    );
  }

  const localeTag = lang === 'ar' ? 'ar-DZ' : lang === 'en' ? 'en-GB' : 'fr-FR';

  return (
    <div className="bg-white rounded-2xl shadow-control border border-slate-200/80 overflow-hidden">
      <div className="bg-[#16324F] px-4 sm:px-6 py-4 text-white">
        <h2 className="text-base sm:text-lg font-bold">
          {t('auditTitle')}
        </h2>
        <p className="text-xs text-sky-200/90 mt-0.5">
          {t('auditSub')}
        </p>
      </div>

      {error && (
        <div className="m-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm">
          {error}
        </div>
      )}

      {logs.length === 0 ? (
        <div className="p-6 text-sm text-slate-500">
          {t('noAuditYet')}
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {logs.map((entry) => (
            <div
              key={entry.id}
              className="px-4 sm:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-sm hover:bg-slate-50/70 transition-colors"
            >
              <div className="min-w-0">
                <p className="font-medium text-slate-900 break-words">{entry.details}</p>
                <p className="text-xs text-slate-500 truncate">
                  {entry.actorEmail} · {entry.action}
                </p>
              </div>
              <time className="text-xs font-mono-tabular text-slate-500 shrink-0">
                {new Date(entry.createdAt).toLocaleString(localeTag)}
              </time>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
