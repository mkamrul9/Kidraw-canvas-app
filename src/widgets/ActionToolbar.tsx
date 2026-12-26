'use client';

import { useTheme } from 'next-themes';
import { AlertCircle, Check, Cloud, Code2, Download, FileImage, FileText, FileUp, Grid3X3, History, Image as ImageIcon, Keyboard, LayoutTemplate, Loader2, Lock, Menu, Moon, PenTool, Search, Trash2 } from 'lucide-react';
import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { SHORTCUTS } from '@/features/canvas/constants/shortcuts';
import { useBoardPanels } from '@/features/canvas/store/useBoardPanels';
import { exportToMermaid } from '@/features/canvas/lib/exportMermaid';
import StudyConflictDialog from '@/features/canvas/components/StudyConflictDialog';
import ImportMermaidModal from '@/features/canvas/components/ImportMermaidModal';
import VersionHistoryModal from '@/features/canvas/components/VersionHistoryModal';
import AiDiagramGeneratorModal from '@/features/canvas/components/AiDiagramGeneratorModal';
import ShareModal from './ShareModal';
import { SaveIndicator } from '@/shared/components/SaveIndicator';
import { ToolButton } from '@/shared/components/ToolButton';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import { cn } from '@/shared/lib/utils';

const PATTERNS = [['solid', 'Plain'], ['dotted', 'Dots'], ['grid', 'Grid']] as const;
const BACKGROUNDS = ['#ffffff', '#f8fafc', '#fef3c7', '#dcfce7', '#e0e7ff', '#fce7f3', '#1e293b', '#0f172a'];

const STUDY_LABELS = {
    opening: 'Opening study journal', pending: 'Changes pending', local: 'Saved on this device',
    synced: 'Cloud synced', conflict: 'Save conflict', error: 'Could not save on this device',
};

/** Save state, including the separate states of the autosave study board. */
export function BoardSaveStatus() {
    const { saveStatus, studyStatus, isReadOnly, loadState } = useCanvasStore();
    if (studyStatus) {
        const Icon = studyStatus === 'pending' || studyStatus === 'opening' ? Loader2
            : studyStatus === 'error' || studyStatus === 'conflict' ? AlertCircle : studyStatus === 'local' ? Cloud : Check;
        return (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Icon className={cn('size-3.5', Icon === Loader2 && 'animate-spin', Icon === AlertCircle && 'text-destructive')} />
                {STUDY_LABELS[studyStatus]}
                {studyStatus === 'conflict' && <StudyConflictDialog />}
            </span>
        );
    }
    if (isReadOnly || loadState !== 'ready') return null;
    return <SaveIndicator status={saveStatus} />;
}

/** Everything that is about the whole board and not needed all the time. */
export default function ActionToolbar() {
    const { layers, isReadOnly, isLocked, toggleLock, bgPattern, setBgPattern, backgroundColor, setBackgroundColor, saveHistory, setIsSearchOpen, setExportCodeContent } = useCanvasStore();
    const { panel, openPanel, closePanel } = useBoardPanels();
    const { resolvedTheme, setTheme } = useTheme();

    const exportAs = (format: 'png' | 'jpeg' | 'svg' | 'pdf') =>
        window.dispatchEvent(new CustomEvent('export-canvas', { detail: format }));

    return (
        <>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <ToolButton size="sm" icon={<Menu />} label="Board menu" tooltipSide="bottom" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" sideOffset={10} className="z-[120] w-60">
                    <DropdownMenuItem onSelect={() => setIsSearchOpen(true)}><Search /> Find on board <DropdownMenuShortcut>Ctrl F</DropdownMenuShortcut></DropdownMenuItem>
                    {!isReadOnly && (
                        <>
                            <DropdownMenuItem onSelect={() => openPanel('library')}><LayoutTemplate /> Templates</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => openPanel('history')}><History /> Version history</DropdownMenuItem>
                        </>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuSub>
                        <DropdownMenuSubTrigger><Download /> Export</DropdownMenuSubTrigger>
                        <DropdownMenuSubContent className="z-[130] w-48">
                            <DropdownMenuItem onSelect={() => exportAs('png')}><ImageIcon /> PNG image</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => exportAs('jpeg')}><FileImage /> JPEG image</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => exportAs('svg')}><PenTool /> SVG drawing</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => exportAs('pdf')}><FileText /> PDF</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setExportCodeContent(exportToMermaid(layers), 'mermaid')}><Code2 /> Mermaid</DropdownMenuItem>
                        </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    {!isReadOnly && (
                        <>
                            <DropdownMenuItem onSelect={() => openPanel('import-mermaid')}><FileUp /> Import Mermaid</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuSub>
                                <DropdownMenuSubTrigger><Grid3X3 /> Background</DropdownMenuSubTrigger>
                                <DropdownMenuSubContent className="z-[130] w-48">
                                    <DropdownMenuLabel>Pattern</DropdownMenuLabel>
                                    {PATTERNS.map(([value, label]) => (
                                        <DropdownMenuCheckboxItem key={value} checked={bgPattern === value} onSelect={(event) => event.preventDefault()}
                                            onCheckedChange={() => { setBgPattern(value); saveHistory(); }}>
                                            {label}
                                        </DropdownMenuCheckboxItem>
                                    ))}
                                    <DropdownMenuLabel>Color</DropdownMenuLabel>
                                    <div className="grid grid-cols-4 gap-2 p-2">
                                        {BACKGROUNDS.map((color) => (
                                            <button key={color} type="button" aria-label={`Background ${color}`} aria-pressed={backgroundColor === color}
                                                onClick={() => { setBackgroundColor(color); saveHistory(); }}
                                                className={cn('size-8 rounded-lg border', backgroundColor === color && 'ring-2 ring-primary')} style={{ backgroundColor: color }} />
                                        ))}
                                    </div>
                                </DropdownMenuSubContent>
                            </DropdownMenuSub>
                            <DropdownMenuCheckboxItem checked={isLocked} onCheckedChange={toggleLock}><Lock /> Lock editing</DropdownMenuCheckboxItem>
                        </>
                    )}
                    <DropdownMenuCheckboxItem checked={resolvedTheme === 'dark'} onCheckedChange={(dark) => setTheme(dark ? 'dark' : 'light')}><Moon /> Dark mode</DropdownMenuCheckboxItem>
                    <DropdownMenuItem onSelect={() => openPanel('shortcuts')}><Keyboard /> Keyboard shortcuts</DropdownMenuItem>
                    {!isReadOnly && (
                        <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" disabled={isLocked || layers.length === 0} onSelect={() => openPanel('clear')}><Trash2 /> Clear board</DropdownMenuItem>
                        </>
                    )}
                </DropdownMenuContent>
            </DropdownMenu>

            <ImportMermaidModal isOpen={panel === 'import-mermaid'} onClose={closePanel} />
            <VersionHistoryModal isOpen={panel === 'history'} onClose={closePanel} />
            <AiDiagramGeneratorModal isOpen={panel === 'ai-diagram'} onClose={closePanel} />
            <ShareModal isOpen={panel === 'share'} onClose={closePanel} />
            <ShortcutsDialog open={panel === 'shortcuts'} onClose={closePanel} />
            <ClearDialog open={panel === 'clear'} onClose={closePanel} />
        </>
    );
}

function ClearDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    const clear = useCanvasStore((state) => state.clear);
    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Clear this board?</DialogTitle>
                    <DialogDescription>Everything on it is removed for everyone. You can bring it back with Undo until you leave the board.</DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onClose}>Cancel</Button>
                    <Button variant="destructive" onClick={() => { clear(); onClose(); }}>Clear board</Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
    return (
        <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
            <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                    <DialogTitle>Keyboard shortcuts</DialogTitle>
                    <DialogDescription>On a Mac, use Cmd in place of Ctrl.</DialogDescription>
                </DialogHeader>
                <div className="gap-8 sm:columns-2">
                    {SHORTCUTS.map(([title, items]) => (
                        <section key={title} className="mb-5 break-inside-avoid">
                            <h3 className="mb-1.5 font-medium">{title}</h3>
                            <dl className="divide-y">
                                {items.map(([label, keys]) => (
                                    <div key={label} className="flex justify-between py-1.5">
                                        <dt className="text-muted-foreground">{label}</dt>
                                        <dd><kbd className="rounded bg-muted px-1.5 py-0.5 font-sans text-xs">{keys}</kbd></dd>
                                    </div>
                                ))}
                            </dl>
                        </section>
                    ))}
                </div>
            </DialogContent>
        </Dialog>
    );
}
