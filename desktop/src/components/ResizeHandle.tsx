import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { cn } from '../lib/utils';

interface ResizeHandleProps {
  orientation: 'vertical' | 'horizontal';
  onDrag: (delta: number) => void;
  onDoubleClick?: () => void;
  label: string;
  className?: string;
}

/**
 * Thin drag handle placed on the edge of a resizable panel.
 * `delta` is the pointer movement since the previous event in screen pixels
 * (positive = right for vertical handles, positive = down for horizontal handles).
 */
export function ResizeHandle({
  orientation,
  onDrag,
  onDoubleClick,
  label,
  className,
}: ResizeHandleProps) {
  const dragRef = useRef<{ last: number } | null>(null);
  const [active, setActive] = useState(false);

  const coordinate = (event: ReactPointerEvent<HTMLDivElement>) =>
    orientation === 'vertical' ? event.clientX : event.clientY;

  const stopDragging = () => {
    dragRef.current = null;
    setActive(false);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { last: coordinate(event) };
    setActive(true);
    document.body.style.cursor = orientation === 'vertical' ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const position = coordinate(event);
    const delta = position - dragRef.current.last;
    if (delta === 0) return;
    dragRef.current.last = position;
    onDrag(delta);
  };

  const handlePointerEnd = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    stopDragging();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    let delta = 0;
    if (orientation === 'vertical') {
      if (event.key === 'ArrowLeft') delta = -step;
      else if (event.key === 'ArrowRight') delta = step;
    } else {
      if (event.key === 'ArrowUp') delta = -step;
      else if (event.key === 'ArrowDown') delta = step;
    }
    if (delta === 0) return;
    event.preventDefault();
    onDrag(delta);
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      tabIndex={0}
      title={`${label} (drag, double-click to reset)`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={() => stopDragging()}
      onDoubleClick={onDoubleClick}
      onKeyDown={handleKeyDown}
      className={cn(
        'group absolute z-30 touch-none select-none outline-none',
        orientation === 'vertical'
          ? 'bottom-0 top-0 w-[6px] cursor-col-resize'
          : 'left-0 right-0 h-[6px] cursor-row-resize',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute rounded-full transition-colors duration-150',
          orientation === 'vertical'
            ? 'bottom-0 left-1/2 top-0 w-[3px] -translate-x-1/2'
            : 'left-0 right-0 top-1/2 h-[3px] -translate-y-1/2',
          active
            ? 'bg-muted-foreground/60'
            : 'bg-transparent group-hover:bg-border group-focus-visible:bg-ring/70',
        )}
      />
    </div>
  );
}
