'use client';

import { useState, useEffect } from 'react';
import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { History, X, Save, Clock, ChevronRight, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';

interface VersionHistoryModalProps {
    isOpen: boolean;
    onClose: () => void;
}

interface Snapshot {
    id: string;
    name: string;
    createdAt: string;
    author: { name: string; image: string } | null;
}

export default function VersionHistoryModal({ isOpen, onClose }: VersionHistoryModalProps) {
    const { boardId, layers, replaceLayers } = useCanvasStore();
    const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
    const [isLoading, setIsLoading] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [snapshotName, setSnapshotName] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    useEffect(() => {
        if (isOpen && boardId) {
            fetchSnapshots();
        }
    }, [isOpen, boardId]);

    const fetchSnapshots = async () => {
        try {
            setIsLoading(true);
            const res = await fetch(`/api/board/${boardId}/snapshots`);
            const data = await res.json();
            if (res.ok) {
                setSnapshots(data.snapshots);
            }
        } catch (err) {
            console.error("Failed to fetch snapshots:", err);
            toast.error("Failed to load version history.");
        } finally {
            setIsLoading(false);
        }
    };

    const handleSaveSnapshot = async () => {
        if (!snapshotName.trim() || !boardId) return;
        try {
            setIsSaving(true);
            const res = await fetch(`/api/board/${boardId}/snapshots`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name: snapshotName.trim(), layers })
            });
            const data = await res.json();
            if (res.ok) {
                setSnapshots([data.snapshot, ...snapshots]);
                setSnapshotName('');
                setIsCreating(false);
                toast.success("Version saved");
            } else {
                toast.error(data.error || "The version could not be saved.");
            }
        } catch (err) {
            console.error("Failed to save snapshot:", err);
            toast.error("The version could not be saved.");
        } finally {
            setIsSaving(false);
        }
    };

    const handleRestore = async (snapshotId: string) => {
        try {
            toast.loading("Restoring…", { id: 'restore' });
            const res = await fetch(`/api/board/${boardId}/snapshots/${snapshotId}`);
            const data = await res.json();
            if (res.ok && data.snapshot) {
                replaceLayers(data.snapshot.layers);
                toast.success("Version restored. Use Undo to go back.", { id: 'restore' });
                onClose();
            } else {
                toast.error(data.error || "Failed to restore.", { id: 'restore' });
            }
        } catch (err) {
            console.error(err);
            toast.error("Failed to restore.", { id: 'restore' });
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[110] flex bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="absolute right-0 top-0 bottom-0 w-full max-w-[400px] bg-popover border-l border-border shadow-lg flex flex-col animate-in slide-in-from-right duration-300">
                <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-primary/10 rounded-lg">
                            <History className="w-5 h-5 text-primary" />
                        </div>
                        <h2 className="text-lg font-bold text-foreground">Version History</h2>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-accent rounded-lg text-muted-foreground hover:text-foreground transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-4 border-b border-border bg-muted/50">
                    {isCreating ? (
                        <div className="flex flex-col gap-2">
                            <input
                                type="text"
                                value={snapshotName}
                                onChange={e => setSnapshotName(e.target.value)}
                                placeholder="e.g. V1 Final Design"
                                className="w-full px-3 py-2 bg-popover border border-border rounded-lg text-sm text-foreground focus:outline-none focus:border-primary"
                                autoFocus
                                onKeyDown={e => { if (e.key === 'Enter') handleSaveSnapshot(); }}
                            />
                            <div className="flex gap-2">
                                <button onClick={() => setIsCreating(false)} className="flex-1 py-2 text-xs font-semibold text-foreground hover:bg-accent rounded-lg">Cancel</button>
                                <button onClick={handleSaveSnapshot} disabled={isSaving || !snapshotName.trim()} className="flex-1 py-2 bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground text-xs font-semibold rounded-lg flex items-center justify-center">
                                    {isSaving ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <Save className="w-3 h-3 mr-1" />} Save
                                </button>
                            </div>
                        </div>
                    ) : (
                        <button onClick={() => setIsCreating(true)} className="w-full py-2.5 bg-accent hover:bg-accent text-foreground text-sm font-semibold rounded-lg flex items-center justify-center transition-colors border border-dashed border-border">
                            <Plus className="w-4 h-4 mr-2" /> Save this version
                        </button>
                    )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-2">
                    {isLoading ? (
                        <div className="flex items-center justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
                    ) : snapshots.length === 0 ? (
                        <div className="text-center p-8 text-sm text-muted-foreground">No saved versions yet. Save one before a big change so you can come back to it.</div>
                    ) : (
                        snapshots.map(snap => (
                            <div key={snap.id} className="p-3 rounded-xl border border-border bg-accent hover:bg-accent transition-colors group">
                                <div className="flex items-start justify-between">
                                    <div className="flex flex-col">
                                        <span className="text-sm font-medium text-foreground">{snap.name}</span>
                                        <span className="text-xs text-muted-foreground flex items-center mt-1">
                                            <Clock className="w-3 h-3 mr-1" />
                                            {new Date(snap.createdAt).toLocaleString()}
                                        </span>
                                    </div>
                                    <button 
                                        onClick={() => handleRestore(snap.id)}
                                        className="px-3 py-1.5 bg-primary/10 text-primary hover:bg-primary hover:text-foreground rounded-lg text-xs font-semibold transition-all flex items-center"
                                    >
                                        Restore <ChevronRight className="w-3 h-3 ml-0.5" />
                                    </button>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    );
}
