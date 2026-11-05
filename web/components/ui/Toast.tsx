'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, XCircle, Info } from 'lucide-react';
import { listRow } from '@/lib/motion';
import { celebrateSuccess } from '@/lib/celebration';

type Tone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
  action?: { label: string; onClick: () => void };
}

interface ToastCtxValue {
  show: (message: string, opts?: { tone?: Tone; action?: ToastItem['action']; duration?: number; celebrate?: boolean }) => void;
}

const ToastCtx = createContext<ToastCtxValue | null>(null);

export function useToast(): ToastCtxValue {
  const c = useContext(ToastCtx);
  if (!c) throw new Error('useToast must be used within ToastProvider');
  return c;
}

const toneIcon: Record<Tone, ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4" />,
  error: <XCircle className="w-4 h-4" />,
  info: <Info className="w-4 h-4" />,
};

/* Semantic status accents: bar + icon use -mid tokens, chips use -bg tints. */
const toneColor: Record<Tone, { chip: string; accent: string }> = {
  success: { chip: 'var(--success-bg)', accent: 'var(--success-mid)' },
  error:   { chip: 'var(--error-bg)',   accent: 'var(--error-mid)' },
  info:    { chip: 'var(--info-bg)',    accent: 'var(--info-mid)' },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  const dismiss = useCallback((id: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const show = useCallback<ToastCtxValue['show']>((message, opts) => {
    const id = ++seq.current;
    setToasts((prev) => [...prev, { id, message, tone: opts?.tone ?? 'info', action: opts?.action }]);
    const ms = opts?.duration ?? 4000;
    timers.current.set(id, setTimeout(() => dismiss(id), ms));
    if (opts?.tone === 'success' && opts.celebrate) void celebrateSuccess();
  }, [dismiss]);

  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        aria-live="polite"
        aria-atomic="false"
        style={{
          position: 'fixed',
          bottom: 'var(--space-5)',
          right: 'var(--space-5)',
          zIndex: 70,
          display: 'flex',
          flexDirection: 'column',
          gap: 'var(--space-2)',
          maxWidth: 'min(92vw, 380px)',
          pointerEvents: 'none',
        }}
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => {
            const colors = toneColor[t.tone];
            return (
              <motion.div
                key={t.id}
                variants={listRow}
                initial="hidden"
                animate="visible"
                exit="exit"
                layout
                className="relative flex items-center gap-3 overflow-hidden rounded-xl border border-[var(--border-primary)] bg-[var(--bg-white)] py-3 pl-4 pr-3 shadow-[var(--shadow-sm)]"
                style={{ pointerEvents: 'auto' }}
              >
                {/* Status accent bar */}
                <span
                  aria-hidden="true"
                  className="absolute inset-y-0 left-0 w-1"
                  style={{ background: colors.accent }}
                />
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
                  style={{ background: colors.chip, color: colors.accent }}
                >
                  {toneIcon[t.tone]}
                </span>
                <span className="flex-1 text-sm text-[var(--text-primary)]">
                  {t.message}
                </span>
                {t.action && (
                  <button
                    className="min-h-[44px] shrink-0 rounded-lg px-3 text-xs font-semibold text-[var(--text-primary)] transition-[transform,opacity] active:scale-[0.98] hover:bg-[var(--bg-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    onClick={() => {
                      t.action!.onClick();
                      dismiss(t.id);
                    }}
                  >
                    {t.action.label}
                  </button>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
