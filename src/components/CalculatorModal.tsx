import { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, Check, Copy, Delete, History, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';

interface CalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Operator = '+' | '-' | '*' | '/';

interface HistoryItem {
  expression: string;
  result: string;
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return 'Erreur';
  const cleaned = Number(n.toPrecision(12));
  if (Object.is(cleaned, -0)) return '0';
  return String(cleaned);
}

function opSymbol(op: Operator): string {
  if (op === '*') return '×';
  if (op === '/') return '÷';
  if (op === '-') return '−';
  return '+';
}

function computeBinary(left: number, right: number, op: Operator): number {
  if (op === '+') return left + right;
  if (op === '-') return left - right;
  if (op === '*') return left * right;
  if (right === 0) return Number.NaN;
  return left / right;
}

export function CalculatorModal({ isOpen, onClose }: CalculatorModalProps) {
  const { t } = useI18n();
  const [display, setDisplay] = useState('0');
  const [accumulator, setAccumulator] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<Operator | null>(null);
  const [waitingForOperand, setWaitingForOperand] = useState(false);
  const [expressionLabel, setExpressionLabel] = useState('');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [copied, setCopied] = useState(false);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (!isOpen) {
      dragOffsetRef.current = { x: 0, y: 0 };
      if (panelRef.current) {
        panelRef.current.style.transform = '';
      }
      setCopied(false);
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

  const clearAll = useCallback(() => {
    setDisplay('0');
    setAccumulator(null);
    setPendingOp(null);
    setWaitingForOperand(false);
    setExpressionLabel('');
  }, []);

  const inputDigit = useCallback(
    (digit: string) => {
      setDisplay((prev) => {
        if (prev === 'Erreur' || waitingForOperand) {
          setWaitingForOperand(false);
          return digit;
        }
        if (prev === '0') return digit;
        if (prev.length >= 16) return prev;
        return prev + digit;
      });
    },
    [waitingForOperand]
  );

  const inputDecimal = useCallback(() => {
    setDisplay((prev) => {
      if (prev === 'Erreur' || waitingForOperand) {
        setWaitingForOperand(false);
        return '0.';
      }
      if (prev.includes('.')) return prev;
      return prev + '.';
    });
  }, [waitingForOperand]);

  const backspace = useCallback(() => {
    setDisplay((prev) => {
      if (prev === 'Erreur' || waitingForOperand) return '0';
      if (prev.length <= 1 || (prev.length === 2 && prev.startsWith('-'))) {
        return '0';
      }
      return prev.slice(0, -1);
    });
  }, [waitingForOperand]);

  const toggleSign = useCallback(() => {
    setDisplay((prev) => {
      if (prev === 'Erreur' || prev === '0') return prev;
      return prev.startsWith('-') ? prev.slice(1) : '-' + prev;
    });
  }, []);

  const applyPercent = useCallback(() => {
    const val = Number(display);
    if (!Number.isFinite(val)) return;
    if (accumulator !== null && pendingOp) {
      const pctVal =
        pendingOp === '+' || pendingOp === '-'
          ? (accumulator * val) / 100
          : val / 100;
      setDisplay(formatNumber(pctVal));
    } else {
      setDisplay(formatNumber(val / 100));
    }
    setWaitingForOperand(false);
  }, [display, accumulator, pendingOp]);

  const chooseOperator = useCallback(
    (nextOp: Operator) => {
      const current = Number(display);
      if (!Number.isFinite(current)) {
        clearAll();
        return;
      }

      if (accumulator === null) {
        setAccumulator(current);
        setExpressionLabel(`${formatNumber(current)} ${opSymbol(nextOp)}`);
      } else if (pendingOp && !waitingForOperand) {
        const res = computeBinary(accumulator, current, pendingOp);
        const formatted = formatNumber(res);
        if (formatted === 'Erreur') {
          setDisplay('Erreur');
          setAccumulator(null);
          setPendingOp(null);
          setWaitingForOperand(true);
          setExpressionLabel('');
          return;
        }
        setDisplay(formatted);
        setAccumulator(res);
        setExpressionLabel(`${formatted} ${opSymbol(nextOp)}`);
      } else {
        setExpressionLabel(`${formatNumber(accumulator)} ${opSymbol(nextOp)}`);
      }

      setPendingOp(nextOp);
      setWaitingForOperand(true);
    },
    [display, accumulator, pendingOp, waitingForOperand, clearAll]
  );

  const evaluate = useCallback(() => {
    if (accumulator === null || !pendingOp) return;
    const current = Number(display);
    if (!Number.isFinite(current)) return;

    const expr = `${formatNumber(accumulator)} ${opSymbol(pendingOp)} ${formatNumber(current)}`;
    const res = computeBinary(accumulator, current, pendingOp);
    const formatted = formatNumber(res);

    setDisplay(formatted);
    setExpressionLabel(`${expr} =`);
    setAccumulator(null);
    setPendingOp(null);
    setWaitingForOperand(true);

    if (formatted !== 'Erreur') {
      setHistory((prev) => [{ expression: expr, result: formatted }, ...prev].slice(0, 5));
    }
  }, [accumulator, pendingOp, display]);

  const handleCopy = async () => {
    if (display === 'Erreur') return;
    try {
      await navigator.clipboard.writeText(display);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const activeTag = (document.activeElement as HTMLElement | null)?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        inputDigit(e.key);
      } else if (e.key === '.' || e.key === ',') {
        e.preventDefault();
        inputDecimal();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        chooseOperator(e.key);
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        evaluate();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        backspace();
      } else if (e.key === '%') {
        e.preventDefault();
        applyPercent();
      } else if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        clearAll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isOpen,
    onClose,
    inputDigit,
    inputDecimal,
    chooseOperator,
    evaluate,
    backspace,
    applyPercent,
    clearAll,
  ]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/40 dark:bg-black/65 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label={t('calculatorTitle')}
    >
      <div ref={panelRef} className="w-full max-w-full sm:max-w-xs">
        <div className="w-full bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-t-3xl sm:rounded-2xl flex flex-col overflow-hidden shadow-elevated-modal animate-panel-enter">
          {/* En-tête déplaçable */}
          <div
            onPointerDown={handleHeaderPointerDown}
            className="bg-[#0F2942] dark:bg-slate-800/95 dark:border-b dark:border-slate-700/80 px-4 pt-2.5 pb-3 sm:py-3 text-white shrink-0 sm:cursor-grab active:sm:cursor-grabbing sm:select-none"
          >
            <div className="sm:hidden w-10 h-1.5 bg-white/30 rounded-full mx-auto mb-2" />
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Calculator className="w-4 h-4 text-sky-300 shrink-0" />
                <h2 className="text-sm font-bold tracking-tight truncate">
                  {t('calculatorTitle')}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={t('close')}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-sky-100/80 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-4 space-y-3 bg-white dark:bg-slate-900">
            {/* Écran */}
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 px-3.5 py-3 space-y-1">
              <div className="flex items-center justify-between gap-2 min-h-[18px]">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular truncate">
                  {expressionLabel || ' '}
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  disabled={display === 'Erreur'}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#16324F] dark:text-blue-400 hover:underline disabled:opacity-40 cursor-pointer shrink-0"
                  title={t('copyResult')}
                >
                  {copied ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {t('copiedResult')}
                      </span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>{t('copyResult')}</span>
                    </>
                  )}
                </button>
              </div>
              <div
                dir="ltr"
                className="text-right text-2xl sm:text-3xl font-bold text-[#0F2942] dark:text-slate-50 font-mono-tabular tracking-tight overflow-x-auto"
              >
                {display}
              </div>
            </div>

            {/* Pavé numérique */}
            <div dir="ltr" className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={clearAll}
                className="min-h-[46px] rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-300 text-sm font-bold hover:bg-rose-100 dark:hover:bg-rose-900/50 active:scale-[0.97] transition-all cursor-pointer"
              >
                C
              </button>
              <button
                type="button"
                onClick={toggleSign}
                className="min-h-[46px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
              >
                ±
              </button>
              <button
                type="button"
                onClick={applyPercent}
                className="min-h-[46px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
              >
                %
              </button>
              <button
                type="button"
                onClick={() => chooseOperator('/')}
                className={`min-h-[46px] rounded-xl text-base font-bold active:scale-[0.97] transition-all cursor-pointer ${
                  pendingOp === '/' && waitingForOperand
                    ? 'bg-blue-700 text-white'
                    : 'bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 text-[#16324F] dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50'
                }`}
              >
                ÷
              </button>

              {['7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => inputDigit(d)}
                  className="min-h-[46px] rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-[#0F2942] dark:text-slate-100 text-base font-semibold font-mono-tabular shadow-control hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => chooseOperator('*')}
                className={`min-h-[46px] rounded-xl text-base font-bold active:scale-[0.97] transition-all cursor-pointer ${
                  pendingOp === '*' && waitingForOperand
                    ? 'bg-blue-700 text-white'
                    : 'bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 text-[#16324F] dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50'
                }`}
              >
                ×
              </button>

              {['4', '5', '6'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => inputDigit(d)}
                  className="min-h-[46px] rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-[#0F2942] dark:text-slate-100 text-base font-semibold font-mono-tabular shadow-control hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => chooseOperator('-')}
                className={`min-h-[46px] rounded-xl text-base font-bold active:scale-[0.97] transition-all cursor-pointer ${
                  pendingOp === '-' && waitingForOperand
                    ? 'bg-blue-700 text-white'
                    : 'bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 text-[#16324F] dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50'
                }`}
              >
                −
              </button>

              {['1', '2', '3'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => inputDigit(d)}
                  className="min-h-[46px] rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-[#0F2942] dark:text-slate-100 text-base font-semibold font-mono-tabular shadow-control hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => chooseOperator('+')}
                className={`min-h-[46px] rounded-xl text-base font-bold active:scale-[0.97] transition-all cursor-pointer ${
                  pendingOp === '+' && waitingForOperand
                    ? 'bg-blue-700 text-white'
                    : 'bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800/70 text-[#16324F] dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50'
                }`}
              >
                +
              </button>

              <button
                type="button"
                onClick={() => inputDigit('0')}
                className="min-h-[46px] rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-[#0F2942] dark:text-slate-100 text-base font-semibold font-mono-tabular shadow-control hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
              >
                0
              </button>
              <button
                type="button"
                onClick={inputDecimal}
                className="min-h-[46px] rounded-xl bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 text-[#0F2942] dark:text-slate-100 text-base font-bold font-mono-tabular shadow-control hover:bg-slate-50 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
              >
                .
              </button>
              <button
                type="button"
                onClick={backspace}
                aria-label="Effacer"
                className="min-h-[46px] rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 active:scale-[0.97] transition-all cursor-pointer"
              >
                <Delete className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={evaluate}
                className="min-h-[46px] rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-base font-bold shadow-sm hover:bg-blue-800 dark:hover:bg-blue-500 active:scale-[0.97] transition-all cursor-pointer"
              >
                =
              </button>
            </div>

            {/* Historique récent */}
            {history.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <History className="w-3 h-3" />
                    <span>{t('calculatorHistory')}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {t('clearHistory')}
                  </button>
                </div>
                <div className="space-y-1 max-h-24 overflow-y-auto">
                  {history.map((item, idx) => (
                    <button
                      key={`${item.expression}-${idx}`}
                      type="button"
                      onClick={() => {
                        setDisplay(item.result);
                        setExpressionLabel(item.expression + ' =');
                        setAccumulator(null);
                        setPendingOp(null);
                        setWaitingForOperand(true);
                      }}
                      dir="ltr"
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-mono-tabular cursor-pointer"
                    >
                      <span className="text-slate-500 dark:text-slate-400 truncate">
                        {item.expression}
                      </span>
                      <span className="font-bold text-[#0F2942] dark:text-slate-100 shrink-0">
                        = {item.result}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
