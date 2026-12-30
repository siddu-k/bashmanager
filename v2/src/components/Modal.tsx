import type { ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '../lib/utils';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  eyebrow?: string;
  description?: string;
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
  description,
  children,
  footer,
  widthClass = 'sm:max-w-[460px]',
  closeOnBackdrop = true,
  showClose = true,
}: ModalProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        showCloseButton={showClose}
        className={cn('gap-0 overflow-hidden p-0', widthClass)}
        onEscapeKeyDown={(event) => {
          if (!closeOnBackdrop) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (!closeOnBackdrop) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (!closeOnBackdrop) event.preventDefault();
        }}
      >
        <div className="flex items-start justify-between gap-4 px-6 pb-1 pr-12 pt-5">
          <div className="min-w-0">
            {title ? (
              <>
                {eyebrow && <div className="mono-label mb-1.5">{eyebrow}</div>}
                <DialogTitle className="text-[17px] font-semibold leading-tight tracking-[-0.02em] text-foreground">
                  {title}
                </DialogTitle>
              </>
            ) : (
              <DialogTitle className="sr-only">Dialog</DialogTitle>
            )}
            {description && (
              <DialogDescription className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                {description}
              </DialogDescription>
            )}
          </div>
        </div>
        <div className="px-6 pb-5 pt-4">{children}</div>
        {footer && (
          <DialogFooter className="mx-0 mb-0 flex-row flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-border bg-muted/30 px-6 py-4">
            {footer}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
