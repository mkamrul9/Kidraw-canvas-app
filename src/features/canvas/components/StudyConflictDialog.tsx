'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import { reviewStudyConflict, resolveStudyConflict } from '@/features/canvas/store/useCanvasStore';
import type { ConflictReview, StudySnapshot } from '@/features/canvas/lib/study-journal';
import type { Choice } from '@/features/canvas/lib/study-merge';

function describe(snapshot: StudySnapshot, key: string): string {
    if (key === 'background') return snapshot.backgroundColor;
    if (key === 'order') return snapshot.layers.map(layer => layer.id.slice(0, 6)).join(' → ') || 'Empty';
    if (key === 'document') return `${snapshot.layers.length} layers, background ${snapshot.backgroundColor}`;
    const layer = snapshot.layers.find(item => 'layer:' + item.id === key);
    return layer ? `${layer.type} at (${Math.round(layer.x)}, ${Math.round(layer.y)}), ${Math.round(layer.width)} × ${Math.round(layer.height)}${layer.text ? ': ' + layer.text.slice(0, 80) : ''}` : 'Deleted';
}

export default function StudyConflictDialog() {
    const [open, setOpen] = useState(false);
    const [review, setReview] = useState<ConflictReview | null>(null);
    const [choices, setChoices] = useState<Record<string, Choice>>({});
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    async function refresh() {
        setBusy(true);
        setError('');
        setReview(null);
        setChoices({});
        try { setReview(await reviewStudyConflict()); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load conflict.'); }
        finally { setBusy(false); }
    }
    function downloadCopy(side: 'local' | 'cloud') {
        if (!review) return;
        const url = URL.createObjectURL(new Blob([JSON.stringify(review[side], null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `kidraw-study-${side}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    async function apply() {
        if (!review) return;
        setBusy(true);
        setError('');
        try { await resolveStudyConflict(review, choices); setOpen(false); }
        catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not resolve conflict.'); }
        finally { setBusy(false); }
    }
    return <>
        <Button variant="ghost" className="text-amber-300" onClick={() => { setOpen(true); void refresh(); }}>Review conflict</Button>
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Review save conflict</DialogTitle>
                    <DialogDescription>Local edits remain on this device until you apply a resolution. Independent layer changes are combined. Concurrent changes to one layer need your choice.</DialogDescription>
                </DialogHeader>
                {review && <div className="space-y-3">
                    <p>Device {review.local.layers.length} layers · Cloud {review.cloud.layers.length} layers · Revision {review.version}</p>
                    <div className="flex flex-wrap gap-2">
                        <Button variant="outline" onClick={() => downloadCopy('local')}>Download device copy</Button>
                        <Button variant="outline" onClick={() => downloadCopy('cloud')}>Download cloud copy</Button>
                    </div>
                    {!review.issues.length && <p>No overlapping changes were found. Apply to combine the two copies.</p>}
                    {review.issues.map(issue => <fieldset key={issue.key} className="rounded border p-3 space-y-2">
                        <legend className="px-1 font-medium">{issue.label}</legend>
                        {(['local', 'cloud'] as const).map(side => <label key={side} className="flex gap-2 items-start">
                            <input type="radio" name={issue.key} checked={choices[issue.key] === side}
                                onChange={() => setChoices(previous => ({ ...previous, [issue.key]: side }))} />
                            <span>{side === 'local' ? 'Device' : 'Cloud'} — {describe(review[side], issue.key)}</span>
                        </label>)}
                    </fieldset>)}
                </div>}
                {error && <p role="alert">{error}</p>}
                <DialogFooter>
                    <Button variant="outline" disabled={busy} onClick={() => void refresh()}>Refresh</Button>
                    <Button disabled={busy || !review || review.issues.some(issue => !choices[issue.key])}
                        onClick={() => void apply()}>Apply resolution</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    </>;
}
