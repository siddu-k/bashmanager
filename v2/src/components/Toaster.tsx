import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn } from '../lib/utils';

export function Toaster() {
  const toasts = useAppStore((state) => state.toasts);
  const dismissToast = useAppStore((state) => state.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[80] flex w-[340px] -translate-x-1/2 flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-lg border border-border bg-popover px-3.5 py-3 text-[12.5px] text-popover-foreground shadow-lg',
          )}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-success" />
          ) : toast.tone === 'error' ? (
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-destructive" />
          ) : (
            <Info size={15} className="mt-0.5 shrink-0 text-muted-foreground" />
          )}
          <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            className="-mr-1 -mt-0.5 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss notification"
          >
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
