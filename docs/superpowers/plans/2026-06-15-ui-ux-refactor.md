# UI/UX Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Modernize the Saadaa Shopify product-lister web frontend with a shared design system, unified motion, and decomposed components — with zero functionality change and no performance regression.

**Architecture:** Foundation-first and incremental. Phase 0 adds design tokens + a central motion-variants library. Phase 1 builds a reusable UI primitive library. Phase 2 polishes the shell and adds route transitions. Phases 3–10 migrate one page at a time onto the primitives, decomposing oversized files as each page is touched. Phase 11 cleans the repo. Phase 12 is a measured performance pass. Every page keeps its exact behavior; the only changes are in the view layer.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind CSS 4, Framer Motion 12, TypeScript 5, Jest 30.

---

## Working Agreements (read once before starting)

- **Craft contract:** every UI task MUST follow `DESIGN.md` at the repo root — the
  synthesized rules from the `impeccable`, `ui-ux-pro-max`, and `frontend-design` skills.
  Key bans to internalize: no gradient text, no decorative glassmorphism (glass only on
  header + true overlays), no bounce/elastic motion, no nested cards, no side-stripe
  accent borders. Motion 150–250ms ease-out (exit faster), stagger 30–50ms, contrast
  ≥ 4.5:1 both themes, touch ≥ 44px, reduced-motion respected.
- **Branch:** all work lands on `refactor/ui-ux-modernization` (already created).
- **Next 16 is not the Next.js in training data.** Before writing any Next-specific
  feature (`template.tsx`, `loading.tsx`, `next/image`, `dynamic`), read the matching
  guide under `web/node_modules/next/dist/docs/01-app/` (per `web/AGENTS.md`).
- **Verification gate (every task that changes UI):**
  1. `cd web && npm run build` → must compile clean (typecheck + build).
  2. `cd web && npm test` → all 41 tests stay green.
  3. `git diff` review → confirm ONLY view-layer markup/styles/motion changed; no
     change to API routes, payload builders, validation, SKU logic, or auth.
- **TDD note:** UI markup refactors do not have unit tests. For those, the failing-test
  step is replaced by the verification gate above. For **lib** changes (motion variants,
  any `shopify-client` split) write real Jest tests first per standard TDD.
- **Decomposition rule:** when splitting a large file, the parent keeps all state, effects,
  data fetching, and Shopify calls. Children receive props and render markup only. Move
  markup + pure handlers down; never relocate anything that changes timing or side effects.
- **RULE #1:** any Shopify write still requires explicit user confirmation. This refactor
  must not add, trigger, or alter a write path.
- **Commit cadence:** one commit per task. Message style: `refactor(ui): <what>` or
  `feat(ui): <primitive>` / `chore(repo): <cleanup>`. End commit messages with:
  `Co-Authored-By: Claude Opus 4.8 (1M context) <noreply@anthropic.com>`.

---

## File Structure (what gets created)

```
web/
  app/
    globals.css                 # MODIFY — add token scales (Phase 0)
    template.tsx                # CREATE — route transition wrapper (Phase 2)
    <route>/loading.tsx         # CREATE per route — skeleton states (Phase 2)
  lib/
    motion.tsx                  # MODIFY — central variants library (Phase 0)
    motion.test.tsx             # CREATE — variant shape tests (Phase 0)
  components/ui/                # primitive library (Phase 1)
    Button.tsx                  # CREATE
    Input.tsx Textarea.tsx Select.tsx Checkbox.tsx Toggle.tsx  # CREATE
    Badge.tsx Tag.tsx StatusPill.tsx                           # CREATE
    Modal.tsx                   # CREATE — dialog w/ focus trap + AnimatePresence
    Toast.tsx                   # CREATE — provider + useToast
    Spinner.tsx EmptyState.tsx Tooltip.tsx Tabs.tsx            # CREATE
    Card.tsx FileDropZone.tsx FileInfoDisplay.tsx HelpTips.tsx Skeleton.tsx VirtualTable.tsx  # MODIFY (align to system)
    index.ts                    # CREATE — barrel export
  components/graphic/           # decompose GraphicUploader (Phase 9)
  app/duplicate/                # decompose duplicate page (Phase 10)
```

---

# PHASE 0 — Foundation (tokens + motion)

### Task 0.1: Add design-token scales to globals.css

**Files:**
- Modify: `web/app/globals.css` (append inside the existing `:root` block, after the
  shadow tokens around line 84, before the legacy mappings)

- [ ] **Step 1: Add scales to `:root`**

Insert these tokens into the existing `:root` (do NOT remove any existing token):

```css
  /* ── Spacing scale ───────────────────────────────────────── */
  --space-1: 4px;   --space-2: 8px;   --space-3: 12px;  --space-4: 16px;
  --space-5: 20px;  --space-6: 24px;  --space-8: 32px;  --space-10: 40px;
  --space-12: 48px; --space-16: 64px;

  /* ── Radius scale ────────────────────────────────────────── */
  --radius-sm: 8px; --radius-md: 12px; --radius-lg: 16px; --radius-xl: 20px;
  --radius-full: 9999px;

  /* ── Typography scale ────────────────────────────────────── */
  --text-xs: 12px; --text-sm: 14px; --text-base: 16px; --text-lg: 18px;
  --text-xl: 22px; --text-2xl: 28px; --text-3xl: 36px;
  --leading-tight: 1.2; --leading-normal: 1.5; --leading-relaxed: 1.65;

  /* ── Z-index scale ───────────────────────────────────────── */
  --z-base: 1; --z-dropdown: 30; --z-header: 40; --z-overlay: 50;
  --z-modal: 60; --z-toast: 70;

  /* ── Motion tokens (ease-out only — NO bounce/overshoot per DESIGN.md) ── */
  --dur-fast: 150ms; --dur-base: 250ms; --dur-slow: 400ms;
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);        /* easeOutQuint */
  --ease-emphasis: cubic-bezier(0.16, 1, 0.3, 1);    /* easeOutExpo — strong, no overshoot */
```

- [ ] **Step 2: Verify build + no regressions**

Run: `cd web && npm run build && npm test`
Expected: build OK, 41 tests pass. (Tokens are additive; nothing references them yet.)

- [ ] **Step 3: Commit**

```bash
git add web/app/globals.css
git commit -m "feat(ui): add spacing/radius/type/z-index/motion token scales"
```

### Task 0.2: Build the central motion-variants library (TDD)

**Files:**
- Modify: `web/lib/motion.tsx`
- Test: `web/lib/motion.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
// web/lib/motion.test.tsx
import { fadeInUp, stagger, modalVariants, listRow, pageTransition } from './motion';

describe('motion variants', () => {
  it('fadeInUp has hidden + visible states', () => {
    expect(fadeInUp.hidden).toBeDefined();
    expect(fadeInUp.visible).toBeDefined();
  });
  it('stagger container sets staggerChildren', () => {
    expect(stagger.container.visible.transition.staggerChildren).toBeGreaterThan(0);
  });
  it('modalVariants has enter and exit', () => {
    expect(modalVariants.hidden).toBeDefined();
    expect(modalVariants.visible).toBeDefined();
    expect(modalVariants.exit).toBeDefined();
  });
  it('listRow and pageTransition are exported', () => {
    expect(listRow.hidden).toBeDefined();
    expect(pageTransition.initial).toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd web && npm test -- motion.test`
Expected: FAIL (exports not defined).

- [ ] **Step 3: Implement the variants library**

Replace the contents of `web/lib/motion.tsx` (keep any existing exports that other
files import — grep first: `grep -rn "from.*lib/motion" web/components web/app`; add the
old export names as aliases if any are in use):

```tsx
'use client';
import type { Variants } from 'framer-motion';

const DUR = { fast: 0.15, base: 0.25, slow: 0.4 };
const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DUR.base, ease: EASE_OUT } },
};

export const fadeInUp: Variants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
};

export const stagger = {
  container: {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.05, delayChildren: 0.04 } },
  } as Variants,
  item: fadeInUp,
};

export const listRow: Variants = {
  hidden: { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: { duration: DUR.fast, ease: EASE_OUT } },
  exit: { opacity: 0, y: -6, transition: { duration: DUR.fast } },
};

export const modalVariants: Variants = {
  hidden: { opacity: 0, scale: 0.97, y: 8 },
  visible: { opacity: 1, scale: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
  exit: { opacity: 0, scale: 0.97, y: 8, transition: { duration: DUR.fast } },
};

export const backdrop: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DUR.base } },
  exit: { opacity: 0, transition: { duration: DUR.fast } },
};

export const pageTransition = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0, transition: { duration: DUR.base, ease: EASE_OUT } },
};

export const hoverLift = { whileHover: { y: -2 }, whileTap: { y: 0, scale: 0.98 } };
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd web && npm test -- motion.test`
Expected: PASS (4 tests).

- [ ] **Step 5: Verify nothing else broke**

Run: `cd web && npm run build && npm test`
Expected: build OK, all tests green. If build fails on a removed export, re-add it as an alias.

- [ ] **Step 6: Commit**

```bash
git add web/lib/motion.tsx web/lib/motion.test.tsx
git commit -m "feat(ui): central motion-variants library"
```

---

# PHASE 1 — UI primitive library

> Each primitive is net-new, self-contained, and uses tokens from Phase 0. After each
> task, run the verification gate. Build the barrel export (`index.ts`) incrementally.

### Task 1.1: Button primitive

**Files:**
- Create: `web/components/ui/Button.tsx`
- Create: `web/components/ui/index.ts`

- [ ] **Step 1: Implement Button**

```tsx
'use client';
import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  children?: ReactNode;
}

const base =
  'inline-flex items-center justify-center gap-2 font-semibold rounded-xl ' +
  'transition-all disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none';

const variants: Record<Variant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-secondary', // see Step 2 for danger styles via style prop
};

const sizes: Record<Size, string> = {
  sm: 'text-sm px-3 min-h-[36px]',
  md: 'text-sm px-5 min-h-[44px]',
  lg: 'text-base px-6 min-h-[48px]',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, children, className = '', disabled, style, ...rest },
  ref,
) {
  const dangerStyle =
    variant === 'danger'
      ? { background: 'var(--error-bg)', color: 'var(--error-text)', border: '1px solid transparent' }
      : undefined;
  return (
    <button
      ref={ref}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      style={{ ...dangerStyle, ...style }}
      {...rest}
    >
      {loading && <span className="spin" aria-hidden style={{ width: 14, height: 14, border: '2px solid currentColor', borderTopColor: 'transparent', borderRadius: '50%' }} />}
      {!loading && icon}
      {children}
    </button>
  );
});
```

- [ ] **Step 2: Create the barrel export**

```ts
// web/components/ui/index.ts
export { Button } from './Button';
```

- [ ] **Step 3: Verification gate**

Run: `cd web && npm run build && npm test`
Expected: build OK (Button unused yet), 41 tests green.

- [ ] **Step 4: Commit**

```bash
git add web/components/ui/Button.tsx web/components/ui/index.ts
git commit -m "feat(ui): Button primitive (variants/sizes/loading/icon)"
```

### Task 1.2: Form controls (Input, Textarea, Select, Checkbox, Toggle)

**Files:**
- Create: `web/components/ui/Input.tsx`, `Textarea.tsx`, `Select.tsx`, `Checkbox.tsx`, `Toggle.tsx`
- Modify: `web/components/ui/index.ts`

- [ ] **Step 1: Implement Input** (others follow the same shape)

```tsx
// web/components/ui/Input.tsx
'use client';
import { forwardRef } from 'react';
import type { InputHTMLAttributes } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = '', invalid, style, ...rest }, ref,
) {
  return (
    <input
      ref={ref}
      className={`input ${className}`}
      style={invalid ? { borderColor: 'var(--error-text)', ...style } : style}
      {...rest}
    />
  );
});
```

```tsx
// web/components/ui/Textarea.tsx
'use client';
import { forwardRef } from 'react';
import type { TextareaHTMLAttributes } from 'react';
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className = '', ...rest }, ref) {
    return <textarea ref={ref} className={`input ${className}`} style={{ minHeight: 88, resize: 'vertical' }} {...rest} />;
  },
);
```

```tsx
// web/components/ui/Select.tsx
'use client';
import { forwardRef } from 'react';
import type { SelectHTMLAttributes } from 'react';
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className = '', children, ...rest }, ref) {
    return <select ref={ref} className={`input ${className}`} {...rest}>{children}</select>;
  },
);
```

```tsx
// web/components/ui/Checkbox.tsx
'use client';
import type { InputHTMLAttributes } from 'react';
export function Checkbox({ label, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
      <input type="checkbox" {...rest} style={{ width: 18, height: 18, accentColor: 'var(--accent-yellow)' }} />
      {label && <span style={{ fontSize: 'var(--text-sm)', color: 'var(--text-primary)' }}>{label}</span>}
    </label>
  );
}
```

```tsx
// web/components/ui/Toggle.tsx
'use client';
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
      <span
        role="switch" aria-checked={checked} tabIndex={0}
        onClick={() => onChange(!checked)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onChange(!checked); } }}
        style={{
          width: 40, height: 24, borderRadius: 'var(--radius-full)', position: 'relative',
          background: checked ? 'var(--accent-yellow)' : 'var(--border-mid)',
          transition: 'background var(--dur-fast) var(--ease-out)', display: 'inline-block',
        }}
      >
        <span style={{
          position: 'absolute', top: 2, left: checked ? 18 : 2, width: 20, height: 20, borderRadius: '50%',
          background: '#fff', transition: 'left var(--dur-fast) var(--ease-out)', boxShadow: 'var(--shadow-sm)',
        }} />
      </span>
      {label && <span style={{ fontSize: 'var(--text-sm)' }}>{label}</span>}
    </label>
  );
}
```

- [ ] **Step 2: Update barrel export**

```ts
export { Input } from './Input';
export { Textarea } from './Textarea';
export { Select } from './Select';
export { Checkbox } from './Checkbox';
export { Toggle } from './Toggle';
```

- [ ] **Step 3: Verification gate** — `cd web && npm run build && npm test` (green).

- [ ] **Step 4: Commit**

```bash
git add web/components/ui/
git commit -m "feat(ui): form-control primitives (Input/Textarea/Select/Checkbox/Toggle)"
```

### Task 1.3: Badge, Tag, StatusPill

**Files:** Create `web/components/ui/Badge.tsx`, `Tag.tsx`, `StatusPill.tsx`; modify `index.ts`.

- [ ] **Step 1: Implement**

```tsx
// web/components/ui/Tag.tsx
import type { ReactNode } from 'react';
type Tone = 'default' | 'success' | 'warning' | 'error' | 'info';
const cls: Record<Tone, string> = {
  default: 'tag', success: 'tag tag-success', warning: 'tag tag-warning',
  error: 'tag tag-error', info: 'tag tag-info',
};
export function Tag({ tone = 'default', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cls[tone]}>{children}</span>;
}
```

```tsx
// web/components/ui/Badge.tsx
import type { ReactNode } from 'react';
export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge badge-yellow">{children}</span>;
}
```

```tsx
// web/components/ui/StatusPill.tsx
type Status = 'success' | 'warning' | 'error' | 'info';
const map: Record<Status, { bg: string; fg: string }> = {
  success: { bg: 'var(--success-bg)', fg: 'var(--success-text)' },
  warning: { bg: 'var(--warning-bg)', fg: 'var(--warning-text)' },
  error: { bg: 'var(--error-bg)', fg: 'var(--error-text)' },
  info: { bg: 'var(--info-bg)', fg: 'var(--info-text)' },
};
export function StatusPill({ status, label }: { status: Status; label: string }) {
  const c = map[status];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '4px 10px',
      borderRadius: 'var(--radius-full)', background: c.bg, color: c.fg, fontSize: 'var(--text-xs)', fontWeight: 600 }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor' }} />{label}
    </span>
  );
}
```

- [ ] **Step 2: barrel export** add Badge, Tag, StatusPill.
- [ ] **Step 3: Verification gate** (green).
- [ ] **Step 4: Commit** `git commit -m "feat(ui): Badge/Tag/StatusPill primitives"`

### Task 1.4: Modal / Dialog primitive

**Files:** Create `web/components/ui/Modal.tsx`; modify `index.ts`.

Read first: `web/node_modules/next/dist/docs/01-app/` is not needed (no Next API). Uses
Framer `AnimatePresence` + `modalVariants`/`backdrop` from Phase 0.

- [ ] **Step 1: Implement Modal**

```tsx
'use client';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { modalVariants, backdrop } from '@/lib/motion';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  width?: number;
}
export function Modal({ open, onClose, title, children, width = 520 }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          variants={backdrop} initial="hidden" animate="visible" exit="exit"
          onClick={onClose}
          style={{ position: 'fixed', inset: 0, zIndex: 'var(--z-modal)' as unknown as number,
            background: 'rgba(22,21,19,0.45)', backdropFilter: 'blur(2px)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', padding: 16 }}
        >
          <motion.div
            ref={ref} tabIndex={-1} role="dialog" aria-modal="true"
            variants={modalVariants} initial="hidden" animate="visible" exit="exit"
            onClick={(e) => e.stopPropagation()}
            className="glass-card"
            style={{ width: '100%', maxWidth: width, maxHeight: '90vh', overflow: 'auto', padding: 24, outline: 'none' }}
          >
            {title && <h2 style={{ fontSize: 'var(--text-xl)', fontWeight: 700, marginBottom: 16 }}>{title}</h2>}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
```

- [ ] **Step 2:** barrel export Modal.
- [ ] **Step 3: Verification gate** (green).
- [ ] **Step 4: Commit** `git commit -m "feat(ui): Modal/Dialog primitive (focus trap, ESC, AnimatePresence)"`

### Task 1.5: Toast provider + useToast

**Files:** Create `web/components/ui/Toast.tsx`; modify `index.ts`; modify `web/app/layout.tsx`
(wrap children with `<ToastProvider>` — read `web/node_modules/next/dist/docs/01-app/` for
the current root-layout convention before editing).

- [ ] **Step 1: Implement Toast**

```tsx
'use client';
import { createContext, useCallback, useContext, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { listRow } from '@/lib/motion';

type Tone = 'success' | 'error' | 'info';
interface Toast { id: number; message: string; tone: Tone; action?: { label: string; onClick: () => void }; }
interface Ctx { show: (message: string, opts?: { tone?: Tone; action?: Toast['action']; duration?: number }) => void; }

const ToastCtx = createContext<Ctx | null>(null);
export function useToast() {
  const c = useContext(ToastCtx);
  if (!c) throw new Error('useToast must be used within ToastProvider');
  return c;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const show = useCallback<Ctx['show']>((message, opts) => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, message, tone: opts?.tone ?? 'info', action: opts?.action }]);
    const ms = opts?.duration ?? 4000;
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);
  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      <div style={{ position: 'fixed', bottom: 20, right: 20, zIndex: 'var(--z-toast)' as unknown as number,
        display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 'min(92vw, 380px)' }}>
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div key={t.id} variants={listRow} initial="hidden" animate="visible" exit="exit" layout
              className="glass-card" style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 1, fontSize: 'var(--text-sm)' }}>{t.message}</span>
              {t.action && (
                <button className="btn-ghost" style={{ minHeight: 'auto', padding: '4px 8px' }}
                  onClick={() => { t.action!.onClick(); setToasts((x) => x.filter((y) => y.id !== t.id)); }}>
                  {t.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
```

- [ ] **Step 2:** barrel export `ToastProvider`, `useToast`. Wrap `web/app/layout.tsx`
  body children with `<ToastProvider>` (preserve the existing dark-mode flash script and
  structure exactly; only add the wrapper).
- [ ] **Step 3: Verification gate** (green).
- [ ] **Step 4: Commit** `git commit -m "feat(ui): Toast provider + useToast"`

### Task 1.6: Spinner, EmptyState, Tooltip, Tabs + align existing primitives

**Files:** Create `Spinner.tsx`, `EmptyState.tsx`, `Tooltip.tsx`, `Tabs.tsx`; modify
existing `Card.tsx`, `FileDropZone.tsx`, `FileInfoDisplay.tsx`, `HelpTips.tsx`,
`Skeleton.tsx`, `VirtualTable.tsx` to use Phase 0 tokens (token swaps only — no behavior
change); modify `index.ts`.

- [ ] **Step 1: Implement the four new primitives**

```tsx
// web/components/ui/Spinner.tsx
export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spin" aria-label="loading" style={{ width: size, height: size, display: 'inline-block',
    border: '2px solid var(--border-mid)', borderTopColor: 'var(--accent-yellow)', borderRadius: '50%' }} />;
}
```

```tsx
// web/components/ui/EmptyState.tsx
import type { ReactNode } from 'react';
export function EmptyState({ icon, title, hint, action }: { icon?: ReactNode; title: string; hint?: string; action?: ReactNode }) {
  return (
    <div style={{ textAlign: 'center', padding: 'var(--space-12) var(--space-4)', color: 'var(--text-secondary)' }}>
      {icon && <div style={{ fontSize: 36, marginBottom: 8 }}>{icon}</div>}
      <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>{title}</div>
      {hint && <div style={{ fontSize: 'var(--text-sm)' }}>{hint}</div>}
      {action && <div style={{ marginTop: 16 }}>{action}</div>}
    </div>
  );
}
```

```tsx
// web/components/ui/Tooltip.tsx
'use client';
import { useState } from 'react';
import type { ReactNode } from 'react';
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const [show, setShow] = useState(false);
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}
      onMouseEnter={() => setShow(true)} onMouseLeave={() => setShow(false)} onFocus={() => setShow(true)} onBlur={() => setShow(false)}>
      {children}
      {show && (
        <span role="tooltip" style={{ position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)',
          marginBottom: 6, padding: '4px 8px', borderRadius: 'var(--radius-sm)', background: 'var(--text-primary)',
          color: 'var(--bg-base)', fontSize: 'var(--text-xs)', whiteSpace: 'nowrap', zIndex: 'var(--z-dropdown)' as unknown as number }}>
          {label}
        </span>
      )}
    </span>
  );
}
```

```tsx
// web/components/ui/Tabs.tsx
'use client';
import { motion } from 'framer-motion';
export function Tabs<T extends string>({ tabs, active, onChange }: { tabs: { id: T; label: string }[]; active: T; onChange: (id: T) => void }) {
  return (
    <div role="tablist" style={{ display: 'inline-flex', gap: 4, background: 'var(--bg-muted)', padding: 4, borderRadius: 'var(--radius-md)' }}>
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={active === t.id} onClick={() => onChange(t.id)}
          style={{ position: 'relative', padding: '8px 14px', borderRadius: 'var(--radius-sm)', border: 'none',
            background: 'transparent', cursor: 'pointer', fontSize: 'var(--text-sm)', fontWeight: 600,
            color: active === t.id ? 'var(--text-primary)' : 'var(--text-secondary)' }}>
          {active === t.id && <motion.span layoutId="tab-bg" style={{ position: 'absolute', inset: 0,
            background: 'var(--bg-white)', borderRadius: 'var(--radius-sm)', boxShadow: 'var(--shadow-xs)', zIndex: -1 }} />}
          {t.label}
        </button>
      ))}
    </div>
  );
}
```

- [ ] **Step 2:** Update existing primitives to use tokens (e.g. hardcoded `16px` →
  `var(--radius-lg)`); do not change props or behavior. Update barrel export with all new
  primitives. Final `index.ts` exports every `ui/` component. **Note:** some existing
  primitives are default exports (e.g. `Skeleton`) — re-export those as
  `export { default as Skeleton } from './Skeleton';`. Verify each file's export style
  (`grep -n export components/ui/<File>.tsx`) before adding its barrel line.
- [ ] **Step 3: Verification gate** (green).
- [ ] **Step 4: Commit** `git commit -m "feat(ui): Spinner/EmptyState/Tooltip/Tabs + token-align existing primitives"`

---

# PHASE 2 — Shell + transitions

### Task 2.1: Route transitions via template.tsx

**Files:** Create `web/app/template.tsx`.

- [ ] **Step 1: Read the Next 16 guide** for `template.tsx` vs `layout.tsx`:
  `web/node_modules/next/dist/docs/01-app/` (find the file/templates guide). Confirm
  `template.tsx` re-mounts on navigation (required for enter animations).
- [ ] **Step 2: Implement**

```tsx
'use client';
import { motion } from 'framer-motion';
import { pageTransition } from '@/lib/motion';
export default function Template({ children }: { children: React.ReactNode }) {
  return <motion.div initial={pageTransition.initial} animate={pageTransition.animate}>{children}</motion.div>;
}
```

- [ ] **Step 3: Verification gate** + manually click between routes; transitions are subtle,
  no layout shift, reduced-motion respected (the global CSS rule already neutralizes it).
- [ ] **Step 4: Commit** `git commit -m "feat(ui): subtle route transitions via template.tsx"`

### Task 2.2: Per-route loading.tsx skeletons

**Files:** Create `loading.tsx` in `web/app/dashboard/`, `collections/`, `colors/`,
`duplicate/`, `graphic/`, `customer-tagger/`, `admin/`.

- [ ] **Step 1:** Read the Next 16 `loading.tsx` convention in the docs dir.
- [ ] **Step 2:** Each `loading.tsx` renders the `<AppHeader>`-less skeleton using the
  existing `Skeleton` primitive (default export; props are `width`/`height`/`borderRadius`/
  `className` — NOT `style`). Example for `collections/loading.tsx`:

```tsx
import Skeleton from '@/components/ui/Skeleton';
export default function Loading() {
  return (
    <div style={{ padding: 'var(--space-6)', display: 'grid', gap: 'var(--space-4)' }}>
      {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} height="96px" borderRadius="16px" />)}
    </div>
  );
}
```

- [ ] **Step 3: Verification gate** (green); throttle network in devtools to see skeletons.
- [ ] **Step 4: Commit** `git commit -m "feat(ui): per-route loading skeletons"`

### Task 2.3: Polish shell components

**Files:** Modify `web/components/AppHeader.tsx`, `NavLinks.tsx`, `Stepper.tsx`,
`ThemeToggle.tsx`, `AnimatedLayout.tsx`.

- [ ] **Step 1:** Replace any ad-hoc Framer variants in these files with the Phase 0
  shared variants. Tighten spacing/typography using tokens. Keep all nav logic,
  role-based visibility, active-state computation, and props **identical**.
- [ ] **Step 2: Verification gate** + manual: nav works on desktop + mobile hamburger,
  active states correct, theme toggle persists, stepper reflects wizard state.
- [ ] **Step 3: Commit** `git commit -m "refactor(ui): unify shell components on shared motion + tokens"`

---

# PHASES 3–10 — Page migration (one page per phase)

**Per-page task template — apply identically to each page below.**

For page `P` with components `[C1..Cn]`:

- [ ] **Step 1: Read** the page + its components in full. Note every piece of state,
  effect, fetch, and Shopify call. List them in the commit body later as "behavior preserved".
- [ ] **Step 2: Read** the relevant Next 16 doc if the page uses `next/image`, server
  components, or route handlers in a way you're unsure about.
- [ ] **Step 3: Swap primitives** — replace raw `<button>`→`Button`, raw inputs→form
  primitives, inline modals→`Modal`, ad-hoc toasts→`useToast`, inline badges→`Tag`/`Badge`,
  spinners→`Spinner`, empty states→`EmptyState`. Markup only.
- [ ] **Step 4: Apply motion** — wrap lists in `stagger` container/item, rows in `listRow`,
  modals already animated via `Modal`. Subtle only.
- [ ] **Step 5: Tighten layout + craft cleanup** — spacing/radius/type tokens, hierarchy,
  depth. Apply `DESIGN.md`: replace any `.text-gradient`/`.gradient-text` usage with a
  solid color + weight/size hierarchy; demote decorative `.glass-card` to solid
  `.card`/`--bg-white` surfaces (keep glass only on header + overlays); remove any
  side-stripe accent borders; ensure no nested cards; tabular-nums on numeric columns.
- [ ] **Step 6: Decompose** any oversized file per the maps below — parent keeps state,
  children take props.
- [ ] **Step 7: Verification gate** — `npm run build` + `npm test` green; `git diff`
  confirms no logic/route/payload change; manual click-through of the page's full flow.
- [ ] **Step 8: Commit** `git commit -m "refactor(ui): migrate <page> to design system"`

### Phase 3 — `login` (`web/app/login/page.tsx`, 162)
No decomposition. Primitive swaps + entrance motion + centered card polish.

### Phase 4 — `admin` (`web/app/admin/page.tsx` 97 + `components/admin/AdminCredentials.tsx` 258, `AdminUserManager.tsx` 257)
Primitive swaps. Password reveal + user CRUD behavior unchanged. Optionally extract a
shared `CredentialRow` if it reduces duplication; otherwise leave structure.

### Phase 5 — `colors` (`components/colors/ColorRepository.tsx`, 299)
Primitive swaps; swatch grid uses `stagger`. **Do not touch** `lib/image-color.ts`,
palette extraction, or the analyze/match logic — view layer only. Keep confetti.

### Phase 6 — `collections` (9 components, ~2,031 lines)
Migrate `CollectionManager`, `CollectionList`, `CollectionDetail`, `CreateCollectionForm`,
`BulkEditor`, `MetafieldEditor`, `ImageMetafield`, `ProductPicker`, `RefPicker`,
`SmartRuleBuilder`. Decompose during migration:
- `RefPicker` (414) → `RefPicker` (orchestrator) + `RefSearchInput` + `RefResultsList`.
- `BulkEditor` (332) → `BulkEditor` (state) + `BulkEditorField` rows.
- Convert `ProductPicker`, `RefPicker` modals to the `Modal` primitive.
Keep metafield reference resolution, image WebP conversion, drag-reorder, and change
tracking exactly as-is.

### Phase 7 — `dashboard` wizard (`components/steps/StepUpload.tsx` 200, `StepValidate.tsx` 359, `StepUploadShopify.tsx` 461, `StepResults.tsx` 277; `context/wizard.tsx`)
Primitive swaps + step transition motion. Decompose:
- `StepUploadShopify` (461) → `StepUploadShopify` (orchestrator) + `PublishProgress` + `VariantRow`.
**Do not touch** `context/wizard.tsx` reducer logic, validation, payload builders, or the
publish/Shopify-write sequence. Keep success confetti in `StepResults`.

### Phase 8 — `customer-tagger` (`web/app/customer-tagger/page.tsx`, 611)
Primitive swaps + list motion. Extract presentational sub-components
(`CustomerRow`, `TagRuleForm`) if it clarifies; keep the compute/apply-tags logic and
API calls unchanged.

### Phase 9 — `graphic` (`components/graphic/GraphicUploader.tsx`, 1,066)
Decompose (parent keeps all state/effects/uploads):
`GraphicUploader` (orchestrator) + `ImageSearchBar` + `ImageGrid` + `ImageCard` +
`BulkActionBar` + `RenameDialog` (uses `Modal`) + `DeleteConfirm` (uses `Modal`) +
`UndoToast` (replaced by `useToast` with an action button). Keep SKU-based filename
generation, rename-to-SKU, reorder, delete, bulk mode, and lightbox behavior exactly.

### Phase 10 — `duplicate` (`web/app/duplicate/page.tsx`, 1,285)
Decompose (parent/page keeps state + API calls):
`DuplicatorView` + `ColorLaunchView` + shared `ProductFilter` + `TransformForm`.
Use `Tabs` to switch the two modes if they were previously toggled. **Preserve the PAUSE
tag on all duplicates** (project rule), the new-color-launch flow, and conflict checks.

---

# PHASE 11 — Repository cleanup

### Task 11.1: Remove junk + extend gitignore

**Files:** delete tracked junk; modify `.gitignore`.

- [ ] **Step 1: Confirm contents one last time**

Run: `cd /Users/saadaa/Documents/shopify-product-lister && git ls-files | grep -E "tmp_b64.txt|code_review_graph.html|build_output"`
Expected: lists `tmp_b64.txt`, `code_review_graph.html` (and any tracked build_output).

- [ ] **Step 2: Remove tracked junk**

```bash
cd /Users/saadaa/Documents/shopify-product-lister
git rm tmp_b64.txt code_review_graph.html
git rm --cached CUserssaadaaAppDataLocalTempbuild_output.txt web/CUserssaadaaAppDataLocalTempbuild_output.txt 2>/dev/null || true
rm -f CUserssaadaaAppDataLocalTempbuild_output.txt web/CUserssaadaaAppDataLocalTempbuild_output.txt
rm -rf __pycache__
```

- [ ] **Step 3: Extend root `.gitignore`** — append:

```
# Build/typecheck artifacts
tsconfig.tsbuildinfo
*build_output*.txt
```

- [ ] **Step 4: Verify build still works**

Run: `cd web && npm run build && npm test`
Expected: green (these files are not imported anywhere; confirm with
`grep -rn "tmp_b64\|code_review_graph" web` → no results).

- [ ] **Step 5: Commit**

```bash
git add .gitignore
git commit -m "chore(repo): remove junk files + ignore build artifacts"
```

---

# PHASE 12 — Performance pass (measured)

### Task 12.1: Baseline measurement

- [ ] **Step 1:** `cd web && npm run build` → record route bundle sizes from the build
  output table into `docs/superpowers/plans/perf-baseline.md` (the build summary lists
  each route's First Load JS).
- [ ] **Step 2: Commit** the baseline file.

### Task 12.2: LazyMotion + shared feature bundle

**Files:** Modify `web/app/layout.tsx` (or a client shell wrapper) to provide `LazyMotion`.

- [ ] **Step 1:** Read framer-motion `LazyMotion` docs. CRITICAL: `domAnimation` does NOT
  include layout animations — the app uses `layoutId` (e.g. `Tabs`) and possibly `layout`,
  which require `domMax`. Audit first: `grep -rn "layout\b\|layoutId" web/components web/app`.
  If layout animations exist, use `features={domMax}`. `MotionProvider` already exists in
  `web/lib/motion.tsx` (currently `strict`). To mount app-wide you must EITHER convert
  EVERY `motion.*` → `m.*` across the whole app (then keep `strict`), OR drop `strict` and
  accept mixed `m`/`motion` (less bundle win). Recommended: convert all to `m.*` + `domMax`
  + `strict`, mount `<MotionProvider>` in `layout.tsx`. Verify EVERY animation still runs
  (shell entrance, modals, toasts, stepper, Tabs layoutId, page transitions, any drag).
- [ ] **Step 2: Verification gate** + visual check of header/modals/lists.
- [ ] **Step 3:** `npm run build` → compare bundle vs baseline; record delta.
- [ ] **Step 4: Commit** `git commit -m "perf(ui): LazyMotion to shrink framer bundle"`

### Task 12.3: Code-split heavy modals/pickers

**Files:** Modify importers of `RefPicker`, `ProductPicker`, `BulkEditor`, lightbox.

- [ ] **Step 1:** Read Next 16 `dynamic()` docs. Convert heavy, conditionally-rendered
  components to `dynamic(() => import(...), { ssr: false, loading: () => <Spinner/> })`.
- [ ] **Step 2: Verification gate** + confirm each opens/works identically.
- [ ] **Step 3:** `npm run build` → record bundle delta.
- [ ] **Step 4: Commit** `git commit -m "perf(ui): code-split heavy modals/pickers"`

### Task 12.4: next/image + memoization

**Files:** Modify components using raw `<img>` (e.g. color grid, image cards); add `useMemo`
to expensive maps (color grid, validation tables).

- [ ] **Step 1:** Read Next 16 `next/image` docs (sizing/`fill`/remotePatterns for the
  Shopify CDN — check `next.config.ts` `images` config; add the Shopify CDN host if needed).
- [ ] **Step 2:** Swap raw `<img>`→`<Image>` where it does not break drag/reorder behavior;
  memoize hot render paths.
- [ ] **Step 3: Verification gate** + visual check images load + reorder/drag still works.
- [ ] **Step 4:** `npm run build` → record final delta vs baseline. Confirm net improvement
  (or no regression) and write a one-line summary into `perf-baseline.md`.
- [ ] **Step 5: Commit** `git commit -m "perf(ui): next/image + memoize hot render paths"`

---

# Final Verification

- [ ] `cd web && npm run build` → clean.
- [ ] `cd web && npm test` → 41 tests green.
- [ ] Walk every page's full flow manually; confirm behavior parity vs `master`.
- [ ] `git log --oneline master..HEAD` → review the full diff is view-layer only.
- [ ] Bundle sizes ≤ baseline (net improvement noted in `perf-baseline.md`).
- [ ] Open a PR from `refactor/ui-ux-modernization` (only when the user asks).
```
