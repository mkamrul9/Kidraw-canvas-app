'use client';

import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';

type Props = { open: boolean; title: string; description: string; action: string; onConfirm: () => void; onClose: () => void };

export function ConfirmDialog({ open, title, description, action, onConfirm, onClose }: Props) {
    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="sm:max-w-sm">
                <DialogHeader>
                    <DialogTitle>{title}</DialogTitle>
                    <DialogDescription>{description}</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>Cancel</Button>
                    <Button variant="destructive" onClick={() => { onClose(); onConfirm(); }}>{action}</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
