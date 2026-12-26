'use client';

import { AlertCircle, Check, CloudOff, Loader2 } from 'lucide-react';
import type { SaveStatus } from '@/shared/lib/save-queue';

const STATES: Record<SaveStatus, { icon: typeof Check; label: string; title: string; tone: string }> = {
    saved: { icon: Check, label: 'Saved', title: 'All changes are saved', tone: 'text-muted-foreground' },
    unsaved: { icon: Loader2, label: 'Saving…', title: 'Saving your changes', tone: 'text-muted-foreground' },
    saving: { icon: Loader2, label: 'Saving…', title: 'Saving your changes', tone: 'text-muted-foreground' },
    offline: { icon: CloudOff, label: 'Offline', title: 'Kept on this device. It will save when you are back online.', tone: 'text-amber-600 dark:text-amber-400' },
    'signed-out': { icon: AlertCircle, label: 'Signed out', title: 'Sign in again to save. Your changes are kept on this device.', tone: 'text-destructive' },
    blocked: { icon: AlertCircle, label: 'Not saved', title: 'The last change could not be saved', tone: 'text-destructive' },
};

export function SaveIndicator({ status }: { status: SaveStatus }) {
    const { icon: Icon, label, title, tone } = STATES[status];
    return (
        <span role="status" title={title} className={`flex items-center gap-1 text-xs whitespace-nowrap ${tone}`}>
            <Icon key={label} className={`size-3.5 ${Icon === Check ? 'animate-in zoom-in-50 fade-in duration-200' : ''} ${Icon === Loader2 ? 'animate-spin' : ''}`} />
            <span className={status === 'saved' ? 'hidden lg:inline' : ''}>{label}</span>
        </span>
    );
}
