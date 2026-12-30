import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { CheckCircle2, Info, X, XCircle, AlertTriangle } from 'lucide-react';
import { cn, uid } from '@/lib/utils';

type ToastTone = 'success' | 'error' | 'info' | 'warning';
interface Toast {
  id: string;
  tone: ToastTone;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}
type ToastInput = Omit<Toast, 'id' | 'tone'> | string;

interface ToastApi {
  success: (t: ToastInput) => void;
  error: (t: ToastInput) => void;
  info: (t: ToastInput) => void;
  warning: (t: ToastInput) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}

const icons = {
  success: <CheckCircle2 className="h-[18px] w-[18px] text-success" />,
  error: <XCircle className="h-[18px] w-[18px] text-danger" />,
  info: <Info className="h-[18px] w-[18px] text-accent" />,
  warning: <AlertTriangle className="h-[18px] w-[18px] text-warning" />,
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (tone: ToastTone) => (input: ToastInput) => {
      const t: Toast = { id: uid(), tone, ...(typeof input === 'string' ? { title: input } : input) };
      setToasts((prev) => [...prev.slice(-3), t]);
      setTimeout(() => dismiss(t.id), tone === 'error' ? 6000 : 4000);
    },
    [dismiss],
  );
  const api: ToastApi = { success: push('success'), error: push('error'), info: push('info'), warning: push('warning') };

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="pointer-events-none fixed bottom-20 right-4 md:bottom-4 z-[100] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={cn('pointer-events-auto flex animate-toast-in items-start gap-3 rounded-xl border border-line bg-white p-3.5 shadow-pop')}
          >
            <span className="mt-px">{icons[t.tone]}</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13.5px] font-medium text-ink">{t.title}</p>
              {t.description && <p className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{t.description}</p>}
              {t.action && (
                <button
                  className="mt-1.5 text-[12.5px] font-semibold text-accent hover:underline"
                  onClick={() => {
                    t.action!.onClick();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
            <button onClick={() => dismiss(t.id)} className="rounded p-0.5 text-ink-subtle hover:bg-black/5 hover:text-ink" aria-label="Dismiss notification">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
