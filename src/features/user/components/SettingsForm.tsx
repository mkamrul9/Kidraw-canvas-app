'use client';

import { useState, useSyncExternalStore, useTransition, type ReactNode } from 'react';
import { signOut, useSession } from 'next-auth/react';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { deleteAccount, updateProfileName } from '@/features/user/actions/user-actions';
import { NEARLY_FULL, formatSize, type Usage } from '@/features/notes/limits';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Input } from '@/shared/components/ui/input';

const THEMES = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as device']] as const;
const PROVIDERS: Record<string, string> = { github: 'GitHub', google: 'Google' };

export default function SettingsForm({ name, email, providers, usage }: { name: string; email: string; providers: string[]; usage: Usage }) {
    const { update } = useSession();
    const { theme, setTheme } = useTheme();
    // The chosen theme is only known in the browser.
    const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
    const [saving, startSaving] = useTransition();
    const [confirming, setConfirming] = useState(false);
    const [typed, setTyped] = useState('');

    const saveName = (form: FormData) => startSaving(async () => {
        try {
            await updateProfileName(String(form.get('name')));
            await update();
            toast.success('Name saved');
        } catch {
            toast.error('Your name could not be saved. Please try again.');
        }
    });
    const remove = () => startSaving(async () => {
        try {
            await deleteAccount();
            await signOut({ callbackUrl: '/' });
        } catch {
            toast.error('Your account could not be deleted. Please try again.');
        }
    });

    return (
        <div className="mt-8 divide-y">
            <Section title="Name" text="Shown to people you share boards with.">
                <form action={saveName} className="flex gap-2">
                    <Input name="name" aria-label="Name" defaultValue={name} maxLength={100} required />
                    <Button type="submit" disabled={saving}>Save</Button>
                </form>
            </Section>
            <Section title="Theme" text="Notebook pages stay white in every theme.">
                <div role="radiogroup" aria-label="Theme" className="flex flex-wrap gap-2">
                    {THEMES.map(([value, label]) => (
                        <Button key={value} role="radio" aria-checked={mounted && theme === value} variant={mounted && theme === value ? 'default' : 'outline'} onClick={() => setTheme(value)}>{label}</Button>
                    ))}
                </div>
            </Section>
            <Section title="Notebook storage" text="Items in Trash count until you delete them forever.">
                <Meter label="Notebooks" value={usage.notebooks} max={usage.maxNotebooks} text={`${usage.notebooks} of ${usage.maxNotebooks}`} />
                <Meter label="Space" value={usage.bytes} max={usage.maxBytes} text={`${formatSize(usage.bytes)} of ${formatSize(usage.maxBytes)}`} />
            </Section>
            <Section title="Sign-in" text={email}>
                <p className="text-sm text-muted-foreground">{providers.length ? `Connected with ${providers.map((provider) => PROVIDERS[provider] ?? provider).join(' and ')}.` : 'No sign-in provider connected.'}</p>
            </Section>
            <Section title="Delete account" text="Deletes your account with all your boards and notebooks. This cannot be undone.">
                <Button variant="destructive" onClick={() => { setTyped(''); setConfirming(true); }}>Delete account…</Button>
            </Section>
            <Dialog open={confirming} onOpenChange={setConfirming}>
                <DialogContent className="sm:max-w-sm">
                    <DialogHeader>
                        <DialogTitle>Delete your account?</DialogTitle>
                        <DialogDescription>All your boards and notebooks are deleted for good, also for people you shared them with. Type DELETE to confirm.</DialogDescription>
                    </DialogHeader>
                    <Input aria-label="Type DELETE to confirm" value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" />
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setConfirming(false)}>Cancel</Button>
                        <Button variant="destructive" disabled={typed !== 'DELETE' || saving} onClick={remove}>Delete account</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

function Meter({ label, value, max, text }: { label: string; value: number; max: number; text: string }) {
    return (
        <div>
            <div className="mb-1.5 flex justify-between text-sm"><span>{label}</span><span className="text-muted-foreground tabular-nums">{text}</span></div>
            <div role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} aria-valuetext={text} className="h-2 overflow-hidden rounded-full bg-muted">
                <div className={`h-full origin-left animate-grow rounded-full ${value >= max * NEARLY_FULL ? 'bg-amber-500' : 'bg-primary'}`} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
            </div>
        </div>
    );
}

function Section({ title, text, children }: { title: string; text: string; children: ReactNode }) {
    return (
        <section className="space-y-3 py-6">
            <div>
                <h2 className="font-medium">{title}</h2>
                <p className="text-sm text-muted-foreground">{text}</p>
            </div>
            {children}
        </section>
    );
}
