import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useAppStore } from '../lib/store';
import { cn } from '../lib/utils';

export function Toaster() {
  const toasts = useAppStore((state) => state.toasts);
  const dismissToast = useAppStore((state) => state.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-5 left-1/2 z-[80] flex w-[330px] -translate-x-1/2 flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            'animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[12.5px] shadow-[0_18px_50px_-18px_rgba(0,0,0,0.85)] backdrop-blur-md',
            toast.tone === 'success' && 'border-lime/25 bg-[#131d10]/95 text-[#e7f5c0]',
            toast.tone === 'error' && 'border-coral/30 bg-[#21110d]/95 text-[#ffc4b7]',
            toast.tone === 'info' && 'border-line-strong bg-panel-3/95 text-ivory',
          )}
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-lime" />
          ) : toast.tone === 'error' ? (
            <AlertTriangle size={15} className="mt-0.5 shrink-0 text-coral" />
          ) : (
            <Info size={15} className="mt-0.5 shrink-0 text-sky" />
          )}
          <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            className="-mr-1 -mt-0.5 rounded-md p-1 text-current/50 transition-colors hover:bg-white/5 hover:text-current"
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
