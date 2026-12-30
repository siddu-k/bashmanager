import { cn } from '../lib/utils';

export function BrandMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <rect width="64" height="64" rx="15" fill="var(--primary)" />
      <rect
        x="4.5"
        y="4.5"
        width="55"
        height="55"
        rx="11"
        stroke="var(--primary-foreground)"
        strokeOpacity="0.14"
        strokeWidth="1.5"
      />
      <path
        d="M18.5 21L30.5 32L18.5 43"
        stroke="var(--primary-foreground)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M34.5 43H46" stroke="var(--primary-foreground)" strokeWidth="7" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-baseline gap-1.5 select-none', className)}>
      <span className="text-[19px] font-semibold leading-none tracking-[-0.045em] text-foreground">
        bashmanager
      </span>
      <span className="mb-[1px] h-1.5 w-1.5 rounded-full bg-foreground/40" />
    </div>
  );
}
