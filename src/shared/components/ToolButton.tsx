'use client';

import { forwardRef, type ComponentProps, type ReactNode } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip';
import { cn } from '@/shared/lib/utils';

export interface ToolButtonProps extends Omit<ComponentProps<typeof Button>, 'size' | 'variant'> {
    icon: ReactNode;
    label: string;
    shortcut?: string;
    isActive?: boolean;
    tooltipSide?: 'top' | 'bottom' | 'left' | 'right';
    size?: 'default' | 'sm';
}

/** Icon button with a tooltip, used by every editor toolbar. Works as a Radix `asChild` trigger. */
export const ToolButton = forwardRef<HTMLButtonElement, ToolButtonProps>(function ToolButton(
    { icon, label, shortcut, isActive, tooltipSide = 'top', size = 'default', className, ...props },
    ref
) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <Button
                    ref={ref}
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={label}
                    aria-pressed={isActive}
                    className={cn(
                        size === 'sm' ? 'size-8' : 'size-9 sm:size-10',
                        'text-muted-foreground hover:bg-accent hover:text-foreground',
                        isActive && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground dark:hover:bg-primary',
                        className
                    )}
                    {...props}
                >
                    {icon}
                </Button>
            </TooltipTrigger>
            <TooltipContent side={tooltipSide} sideOffset={6}>
                {label}
                {shortcut && <kbd className="font-sans opacity-60">{shortcut}</kbd>}
            </TooltipContent>
        </Tooltip>
    );
});
