'use client';

import { useState, type ComponentProps } from 'react';
import { cn } from '@/shared/lib/utils';

const SIDES = {
    left: ['slide-in-from-left-6', 'slide-out-to-left-6'],
    right: ['slide-in-from-right-6', 'slide-out-to-right-6'],
    top: ['slide-in-from-top-4', 'slide-out-to-top-4'],
    bottom: ['slide-in-from-bottom-4', 'slide-out-to-bottom-4'],
};

type Props = ComponentProps<'div'> & { open: boolean; from: keyof typeof SIDES };

/** A panel that slides in when opened, and stays just long enough to slide out when closed. */
export function Reveal({ open, from, className, ...props }: Props) {
    const [shown, setShown] = useState(open);
    if (open && !shown) setShown(true);
    if (!shown) return null;
    const [enter, leave] = SIDES[from];
    return (
        <div
            {...props}
            inert={!open}
            className={cn('duration-200 ease-out', open ? `animate-in fade-in ${enter}` : `animate-out fade-out fill-mode-forwards ${leave}`, className)}
            onAnimationEnd={(event) => event.target === event.currentTarget && !open && setShown(false)}
        />
    );
}
