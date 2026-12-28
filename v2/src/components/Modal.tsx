import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '../lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  eyebrow?: string;
  children: ReactNode;
  footer?: ReactNode;
  widthClass?: string;
  centered?: boolean;
  closeOnBackdrop?: boolean;
  showClose?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  widthClass = 'max-w-[460px]',
  centered = false,
  closeOnBackdrop = true,
  showClose = true,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={cn('modal-backdrop', centered && 'centered')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && closeOnBackdrop) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        className={cn('modal-card', widthClass)}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {(title || showClose) && (
          <div className="flex items-start justify-between gap-4 px-5 pt-5">
            <div className="min-w-0">
              {eyebrow && <div className="mono-label mb-1.5">{eyebrow}</div>}
              {title && (
                <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.02em] text-ivory">
                  {title}
                </h2>
              )}
            </div>
            {showClose && (
              <button
                type="button"
                className="icon-btn -mr-2 -mt-1.5 shrink-0"
                onClick={onClose}
                aria-label="Close dialog"
              >
                <X size={16} />
              </button>
            )}
          </div>
        )}
        <div className="px-5 pb-5 pt-4">{children}</div>
        {footer && (
          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
