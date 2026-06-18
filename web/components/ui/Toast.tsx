'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, XCircle, Info } from 'lucide-react';
import { listRow } from '@/lib/motion';

type Tone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: Tone;
  action?: { label: string; onClick: () => void };
}

interface ToastCtxValue {
  show: (message: string, opts?: { tone?: Tone; action?: ToastItem['action']; duration?: number }) => void;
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

const toneColor: Record<Tone, { bg: string; accent: string }> = {
  success: { bg: 'var(--success-bg)', accent: 'var(--success-text)' },
  error:   { bg: 'var(--error-bg)',   accent: 'var(--error-text)' },
  info:    { bg: 'var(--info-bg)',    accent: 'var(--info-text)' },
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
                className="card"
                style={{
                  padding: 'var(--space-3) var(--space-4)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 'var(--space-3)',
                  pointerEvents: 'auto',
                  boxShadow: 'var(--shadow-lg)',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    background: colors.bg,
                    color: colors.accent,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {toneIcon[t.tone]}
                </span>
                <span style={{ flex: 1, fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>
                  {t.message}
                </span>
                {t.action && (
                  <button
                    className="btn-ghost"
                    style={{ minHeight: 'auto', padding: '4px 8px', fontSize: 'var(--text-xs)', fontWeight: 600 }}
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
