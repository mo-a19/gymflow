import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from './primitives';

/* Body scroll lock + escape key, shared by modal & drawer */
function useOverlayBehaviour(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
}

/** Portal target that inherits the current app's accent CSS variables. */
function usePortalTarget() {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setEl(document.getElementById('app-portal') ?? document.body);
  }, []);
  return el;
}

/* ------------------------------------------------------------------ Modal */
export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  className,
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}) {
  useOverlayBehaviour(open, onClose);
  const target = usePortalTarget();
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) setTimeout(() => panelRef.current?.querySelector<HTMLElement>('input,textarea,select')?.focus(), 30);
  }, [open]);
  if (!open || !target) return null;
  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="absolute inset-0 animate-fade-in bg-[#0b0b14]/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        ref={panelRef}
        className={cn(
          'relative flex max-h-[92vh] w-full animate-scale-in flex-col rounded-t-2xl border border-line bg-white shadow-pop sm:rounded-2xl',
          width,
          className,
        )}
      >
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
            <div>
              {title && <h2 className="text-[16px] font-semibold text-ink">{title}</h2>}
              {description && <p className="mt-1 text-[13px] text-ink-muted">{description}</p>}
            </div>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close dialog">
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-[#fbfbfc] px-5 py-3 rounded-b-2xl">{footer}</div>}
      </div>
    </div>,
    target,
  );
}

/* ------------------------------------------------------------------ Drawer */
export function Drawer({
  open,
  onClose,
  title,
  children,
  footer,
  side = 'right',
  width = 'max-w-md',
}: {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  side?: 'left' | 'right';
  width?: string;
}) {
  useOverlayBehaviour(open, onClose);
  const target = usePortalTarget();
  if (!open || !target) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true">
      <div className="absolute inset-0 animate-fade-in bg-[#0b0b14]/35" onClick={onClose} />
      <div
        className={cn(
          'absolute top-0 flex h-full w-full flex-col bg-white shadow-pop',
          width,
          side === 'right' ? 'right-0 animate-slide-in-right' : 'left-0 animate-slide-in-left',
        )}
      >
        {title && (
          <div className="flex items-center justify-between border-b border-line px-5 py-4">
            <div className="text-[16px] font-semibold">{title}</div>
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close panel">
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
        <div className="flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <div className="border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>,
    target,
  );
}

/* ------------------------------------------------------------------ Confirm dialog (promise-based) */
interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
}
const ConfirmContext = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal
        open={!!state}
        onClose={() => close(false)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => close(false)}>
              {state?.cancelLabel ?? 'Cancel'}
            </Button>
            <Button variant={state?.tone === 'danger' ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
              {state?.confirmLabel ?? 'Confirm'}
            </Button>
          </>
        }
      >
        {state && (
          <div className="flex gap-3.5 pt-1">
            <div className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', state.tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-accent/10 text-accent')}>
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-[15px] font-semibold">{state.title}</h3>
              {state.description && <div className="mt-1 text-[13px] leading-relaxed text-ink-muted">{state.description}</div>}
            </div>
          </div>
        )}
      </Modal>
    </ConfirmContext.Provider>
  );
}

/* ------------------------------------------------------------------ Dropdown menu */
export interface MenuItem {
  label: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  hint?: ReactNode;
}

export function Dropdown({
  trigger,
  items,
  align = 'end',
  width = 'w-52',
  header,
  children,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => ReactNode;
  items?: MenuItem[];
  align?: 'start' | 'end';
  width?: string;
  header?: ReactNode;
  children?: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const target = usePortalTarget();
  const [pos, setPos] = useState<{ top: number; left?: number; right?: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onMove = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  // Menus render in a portal with fixed positioning so scroll containers (tables) never clip them.
  useLayoutEffect(() => {
    if (!open || !ref.current) {
      setPos(null);
      return;
    }
    const trig = ref.current.getBoundingClientRect();
    const h = menuRef.current?.offsetHeight ?? 0;
    const flipUp = trig.bottom + h + 12 > window.innerHeight && trig.top > h + 12;
    const top = flipUp ? trig.top - h - 6 : trig.bottom + 6;
    setPos(align === 'end' ? { top, right: window.innerWidth - trig.right } : { top, left: trig.left });
  }, [open, align]);

  const close = () => setOpen(false);
  return (
    <div ref={ref} className="relative inline-flex">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open &&
        target &&
        createPortal(
        <div
          ref={menuRef}
          role="menu"
          style={pos ? { top: pos.top, left: pos.left, right: pos.right } : { top: -9999, left: -9999 }}
          className={cn('fixed z-[95] animate-scale-in overflow-hidden rounded-xl border border-line bg-white p-1 shadow-pop', width)}
        >
          {header}
          {children
            ? children(close)
            : items?.map((it, i) =>
                it.divider ? (
                  <div key={i} className="my-1 h-px bg-line" />
                ) : (
                  <button
                    key={i}
                    role="menuitem"
                    disabled={it.disabled}
                    onClick={() => {
                      close();
                      it.onClick?.();
                    }}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors disabled:opacity-40',
                      it.danger ? 'text-danger-ink hover:bg-danger-soft' : 'text-ink-2 hover:bg-[#f4f4f7]',
                    )}
                  >
                    {it.icon && <span className="flex h-4 w-4 items-center justify-center opacity-80 [&>svg]:h-4 [&>svg]:w-4">{it.icon}</span>}
                    <span className="flex-1">{it.label}</span>
                    {it.hint && <span className="text-[11px] text-ink-subtle">{it.hint}</span>}
                  </button>
                ),
              )}
        </div>,
        target,
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ Tooltip */
export function Tooltip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'right' }) {
  const pos = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-1.5',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-1.5',
    right: 'left-full top-1/2 -translate-y-1/2 ml-2',
  }[side];
  return (
    <span className="group/tt relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-[90] whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11.5px] font-medium text-white opacity-0 shadow-pop transition-opacity delay-100 group-hover/tt:opacity-100 group-focus-within/tt:opacity-100',
          pos,
        )}
      >
        {content}
      </span>
    </span>
  );
}
