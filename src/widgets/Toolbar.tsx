'use client';

import { useRef } from 'react';
import { Bot, Code2, Eraser, Frame, Globe, Hand, ImagePlus, Lasso, LayoutTemplate, MoreHorizontal, MousePointer2, PenLine, Shapes, Sparkles, StickyNote, Type, Wand2 } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { useBoardPanels } from '@/features/canvas/store/useBoardPanels';
import { ToolButton } from '@/shared/components/ToolButton';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import type { Tool } from '@/features/canvas/types';

const MORE_TOOLS: { tool: Tool; label: string; icon: typeof Lasso; shortcut?: string }[] = [
    { tool: 'lasso', label: 'Lasso select', icon: Lasso, shortcut: 'L' },
    { tool: 'frame', label: 'Frame', icon: Frame, shortcut: 'F' },
    { tool: 'code', label: 'Code block', icon: Code2 },
    { tool: 'embed', label: 'Embed link or video', icon: Globe },
    { tool: 'laser', label: 'Laser pointer', icon: Wand2, shortcut: 'K' },
];

/** The main tools, centerd at the bottom of the board. */
export default function Toolbar() {
    const { activeTool, activeEraserType, isReadOnly, setActiveTool } = useCanvasStore(useShallow((s) => ({
        activeTool: s.activeTool, activeEraserType: s.activeEraserType, isReadOnly: s.isReadOnly, setActiveTool: s.setActiveTool,
    })));
    const openPanel = useBoardPanels((s) => s.openPanel);
    const fileInput = useRef<HTMLInputElement>(null);
    const moreTool = MORE_TOOLS.find(({ tool }) => tool === activeTool);
    const MoreIcon = moreTool?.icon ?? MoreHorizontal;

    const tool = (name: Tool, label: string, Icon: typeof Hand, shortcut: string, isActive = activeTool === name) => (
        <ToolButton icon={<Icon />} label={label} shortcut={shortcut} isActive={isActive} onClick={() => setActiveTool(name)} />
    );

    return (
        <div role="toolbar" aria-label="Tools" className="pointer-events-auto flex animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out items-center gap-0.5 rounded-2xl border bg-popover p-1 shadow-lg">
            {tool('select', 'Select', MousePointer2, 'V')}
            {tool('hand', 'Move around', Hand, 'H')}
            {!isReadOnly && (
                <>
                    <div className="mx-0.5 h-6 w-px bg-border" />
                    {tool('pen', 'Draw', PenLine, 'P', activeTool === 'pen' || activeTool === 'pencil')}
                    {tool(activeEraserType, 'Eraser', Eraser, 'E', activeTool === 'eraser' || activeTool === 'object-eraser')}
                    {tool('shape', 'Shapes and arrows', Shapes, 'S')}
                    {tool('text', 'Text', Type, 'T')}
                    {tool('sticky', 'Sticky note', StickyNote, 'N')}
                    <ToolButton icon={<ImagePlus />} label="Add image or PDF" onClick={() => fileInput.current?.click()} />
                    <input
                        ref={fileInput}
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(event) => {
                            const file = event.target.files?.[0];
                            if (file) window.dispatchEvent(new CustomEvent('insert-file', { detail: file }));
                            event.target.value = ''; // Allow choosing the same file again.
                            setActiveTool('select');
                        }}
                    />
                    <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                            <ToolButton icon={<MoreIcon />} label={moreTool?.label ?? 'More tools'} isActive={Boolean(moreTool)} />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="top" align="end" sideOffset={10} className="z-[120] w-56">
                            {MORE_TOOLS.map(({ tool: name, label, icon: Icon, shortcut }) => (
                                <DropdownMenuItem key={name} onSelect={() => setActiveTool(name)}>
                                    <Icon /> {label}
                                    {shortcut && <DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>}
                                </DropdownMenuItem>
                            ))}
                            <DropdownMenuItem onSelect={() => openPanel('library')}><LayoutTemplate /> Templates</DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuLabel>AI</DropdownMenuLabel>
                            <DropdownMenuItem onSelect={() => openPanel('ai-diagram')}><Sparkles /> Text to diagram</DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => window.dispatchEvent(new Event('trigger-ai-explainer'))}><Bot /> Explain this board</DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </>
            )}
        </div>
    );
}
