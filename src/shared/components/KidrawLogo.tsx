import { useId } from 'react';
import { cn } from '@/shared/lib/utils';

/**
 * The Kidraw mark: a K whose arm is a pen drawing its leg.
 * The same drawing is in src/app/icon.svg; run `node scripts/icons.mjs` after changing that file.
 */
export function KidrawMark({ size = 28, drawing = false, className }: { size?: number; drawing?: boolean; className?: string }) {
    const gradient = useId();
    return (
        <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden data-drawing={drawing || undefined} className={cn('kidraw-mark shrink-0', className)}>
            <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#7C5CFC" /><stop offset="1" stopColor="#5227D6" /></linearGradient>
            </defs>
            <rect width="32" height="32" rx="8" fill={`url(#${gradient})`} />
            <g stroke="#fff" strokeWidth="4" strokeLinecap="round">
                <path d="M10 7.8v16.4" pathLength="1" className="mark-stem" />
                <path d="M14.5 17.2c4 .2 6.4 2.8 7.9 7" pathLength="1" className="mark-leg" />
            </g>
            <path d="m13.6 16.2 1.4-4.6 5.6-5.4a2.1 2.1 0 0 1 3 0 2.1 2.1 0 0 1 0 3l-5.4 5.6z" fill="#FFC857" className="mark-pen" />
        </svg>
    );
}

export default function KidrawLogo({ size = 28, showText = true, className, textClassName = 'text-lg' }: { size?: number; showText?: boolean; className?: string; textClassName?: string }) {
    return (
        <span className={cn('group/logo flex items-center gap-2', className)}>
            <KidrawMark size={size} />
            {showText && <span className={cn('font-bold tracking-[-0.035em]', textClassName)}>Kidraw</span>}
        </span>
    );
}
