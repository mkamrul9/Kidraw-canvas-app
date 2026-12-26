'use client';

import type { ReactNode } from 'react';
import { useEditorState } from '@tiptap/react';
import { Bold, Check, ChevronDown, Copy, Eraser, Hand, Highlighter, Italic, Lasso, List, ListChecks, ListOrdered, Pen, Redo2, Trash2, Type, Underline, Undo2 } from 'lucide-react';
import { Button } from '@/shared/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/shared/components/ui/dropdown-menu';
import { ToolButton } from '@/shared/components/ToolButton';
import { cn } from '@/shared/lib/utils';
import { useNoteTools, type NoteTool } from '../store/useNoteTools';
import { useNotebookStore } from '../store/useNotebookStore';
import { moveStroke } from '../lib/ink';
import type { PageControls } from './PageEditor';

const TOOLS: { id: NoteTool; label: string; shortcut: string; icon: typeof Pen }[] = [
    { id: 'type', label: 'Type', shortcut: 'T', icon: Type },
    { id: 'pen', label: 'Pen', shortcut: 'P', icon: Pen },
    { id: 'highlighter', label: 'Highlighter', shortcut: 'H', icon: Highlighter },
    { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: Eraser },
    { id: 'lasso', label: 'Select ink', shortcut: 'L', icon: Lasso },
];
export const TOOL_KEYS: Record<string, NoteTool> = Object.fromEntries(TOOLS.map((tool) => [tool.shortcut.toLowerCase(), tool.id]));

const INK = {
    pen: { colors: ['#1e293b', '#2563eb', '#dc2626', '#16a34a', '#7c3aed'], sizes: [2.5, 4, 7] },
    highlighter: { colors: ['#facc15', '#4ade80', '#38bdf8', '#f472b6', '#fb923c'], sizes: [14, 20, 30] },
};
const ERASER_SIZES = [12, 24, 48];
const SIZE_NAMES = ['Thin', 'Medium', 'Thick'];

const Divider = () => <span className="mx-0.5 h-6 w-px shrink-0 bg-border" />;
const Bar = ({ children, label }: { children: ReactNode; label: string }) => (
    <div role="toolbar" aria-label={label} className="pointer-events-auto flex max-w-full animate-in fade-in slide-in-from-bottom-2 duration-200 ease-out items-center gap-0.5 overflow-x-auto rounded-xl border bg-popover p-1 shadow-lg [scrollbar-width:none]">
        {children}
    </div>
);

export default function NoteToolbar({ controls, pageId }: { controls: PageControls | null; pageId: string }) {
    const { tool, setTool } = useNoteTools();
    return (
        <>
            {controls && <Options controls={controls} pageId={pageId} />}
            <Bar label="Tools">
                {TOOLS.map(({ id, label, shortcut, icon: Icon }) => (
                    <ToolButton
                        key={id}
                        icon={<Icon className="size-5" />}
                        label={label}
                        shortcut={shortcut}
                        isActive={tool === id}
                        onClick={() => {
                            setTool(id);
                            if (id === 'type') setTimeout(() => controls?.editor.commands.focus());
                        }}
                    />
                ))}
                <Divider />
                <ToolButton icon={<Undo2 className="size-5" />} label="Undo" shortcut="Ctrl+Z" disabled={!controls?.canUndo} onClick={() => controls?.undo()} />
                <ToolButton icon={<Redo2 className="size-5" />} label="Redo" shortcut="Ctrl+Y" disabled={!controls?.canRedo} onClick={() => controls?.redo()} />
            </Bar>
        </>
    );
}

/** The few settings that matter for the tool in use. */
function Options({ controls, pageId }: { controls: PageControls; pageId: string }) {
    const tools = useNoteTools();
    const { tool, setInk, set } = tools;
    if (tool === 'type') return <TextOptions controls={controls} />;
    if (tool === 'lasso') return <SelectionOptions controls={controls} pageId={pageId} />;
    if (tool === 'eraser') {
        return (
            <Bar label="Eraser">
                <Sizes sizes={ERASER_SIZES} value={tools.eraserSize} onPick={(eraserSize) => set({ eraserSize })} />
                <FingerToggle />
            </Bar>
        );
    }
    const ink = tools[tool];
    return (
        <Bar label={tool === 'pen' ? 'Pen' : 'Highlighter'}>
            <Colors colors={INK[tool].colors} value={ink.color} onPick={(color) => setInk(tool, { color })} />
            <Divider />
            <Sizes sizes={INK[tool].sizes} value={ink.size} onPick={(size) => setInk(tool, { size })} />
            <FingerToggle />
        </Bar>
    );
}

function Colors({ colors, value, onPick }: { colors: string[]; value?: string; onPick: (color: string) => void }) {
    const isCustom = value !== undefined && !colors.includes(value);
    return (
        <>
            {colors.map((color) => (
                <button key={color} type="button" aria-label={`Color ${color}`} aria-pressed={value === color} onClick={() => onPick(color)} className="flex size-8 shrink-0 items-center justify-center rounded-lg hover:bg-accent">
                    <span className={cn('size-5 rounded-full border border-black/10 transition-transform duration-150', value === color && 'scale-90 ring-2 ring-primary ring-offset-2 ring-offset-popover')} style={{ backgroundColor: color }} />
                </button>
            ))}
            <label title="More colors" className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-accent focus-within:ring-2 focus-within:ring-ring">
                <span
                    className={cn('size-5 rounded-full', isCustom && 'ring-2 ring-primary ring-offset-2 ring-offset-popover')}
                    style={{ background: isCustom ? value : 'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #6366f1, #ec4899, #ef4444)' }}
                />
                <input type="color" aria-label="More colors" className="sr-only" value={value ?? '#7c3aed'} onChange={(event) => onPick(event.target.value)} />
            </label>
        </>
    );
}

function Sizes({ sizes, value, onPick }: { sizes: number[]; value: number; onPick: (size: number) => void }) {
    return sizes.map((size, index) => (
        <ToolButton
            key={size}
            size="sm"
            label={SIZE_NAMES[index]}
            isActive={value === size}
            onClick={() => onPick(size)}
            icon={<span className="rounded-full bg-current" style={{ width: 5 + index * 5, height: 5 + index * 5 }} />}
        />
    ));
}

/** Only useful on touch screens, where it decides between palm rejection and finger drawing. */
function FingerToggle() {
    const { fingerDraws, stylusSeen, set } = useNoteTools();
    const draws = fingerDraws ?? !stylusSeen;
    return (
        <span className="hidden items-center pointer-coarse:flex">
            <Divider />
            <ToolButton
                size="sm"
                icon={<Hand className="size-4" />}
                label={draws ? 'Fingers draw. Tap to use the stylus only.' : 'Fingers scroll. Tap to draw with a finger.'}
                isActive={draws}
                onClick={() => set({ fingerDraws: !draws })}
            />
        </span>
    );
}

function TextOptions({ controls: { editor } }: { controls: PageControls }) {
    const state = useEditorState({
        editor,
        selector: ({ editor }) => ({
            style: editor.isActive('heading', { level: 1 }) ? 'Title' : editor.isActive('heading', { level: 2 }) ? 'Heading' : 'Text',
            bold: editor.isActive('bold'),
            italic: editor.isActive('italic'),
            underline: editor.isActive('underline'),
            highlight: editor.isActive('highlight'),
            bullets: editor.isActive('bulletList'),
            numbers: editor.isActive('orderedList'),
            tasks: editor.isActive('taskList'),
        }),
    });
    const run = () => editor.chain().focus();
    const styles = [
        { name: 'Title', className: 'text-lg font-bold', apply: () => run().setHeading({ level: 1 }).run() },
        { name: 'Heading', className: 'text-base font-semibold', apply: () => run().setHeading({ level: 2 }).run() },
        { name: 'Text', className: '', apply: () => run().setParagraph().run() },
    ];
    const buttons = [
        { label: 'Bold', shortcut: 'Ctrl+B', icon: Bold, active: state.bold, toggle: () => run().toggleBold().run() },
        { label: 'Italic', shortcut: 'Ctrl+I', icon: Italic, active: state.italic, toggle: () => run().toggleItalic().run() },
        { label: 'Underline', shortcut: 'Ctrl+U', icon: Underline, active: state.underline, toggle: () => run().toggleUnderline().run() },
        { label: 'Highlight', icon: Highlighter, active: state.highlight, toggle: () => run().toggleHighlight().run() },
        null,
        { label: 'Bulleted list', icon: List, active: state.bullets, toggle: () => run().toggleBulletList().run() },
        { label: 'Numbered list', icon: ListOrdered, active: state.numbers, toggle: () => run().toggleOrderedList().run() },
        { label: 'Checklist', icon: ListChecks, active: state.tasks, toggle: () => run().toggleTaskList().run() },
    ];
    return (
        <Bar label="Text">
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="sm" className="w-24 shrink-0 justify-between">{state.style}<ChevronDown className="size-4 opacity-60" /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" onCloseAutoFocus={(event) => { event.preventDefault(); editor.commands.focus(); }}>
                    {styles.map((style) => (
                        <DropdownMenuItem key={style.name} onSelect={style.apply} className={cn('justify-between gap-6', style.className)}>
                            {style.name}{state.style === style.name && <Check className="size-4" />}
                        </DropdownMenuItem>
                    ))}
                </DropdownMenuContent>
            </DropdownMenu>
            {buttons.map((button, index) =>
                button ? (
                    // Keep the keyboard and the text selection while pressing.
                    <ToolButton key={button.label} size="sm" label={button.label} shortcut={button.shortcut} isActive={button.active} icon={<button.icon className="size-4" />} onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()} onClick={button.toggle} />
                ) : <Divider key={index} />
            )}
        </Bar>
    );
}

function SelectionOptions({ controls, pageId }: { controls: PageControls; pageId: string }) {
    const { selected, setSelected, changeInk } = controls;
    const strokes = useNotebookStore((state) => state.open[pageId]?.strokes) ?? [];
    if (!selected.length) {
        return <p className="pointer-events-none animate-in fade-in slide-in-from-bottom-2 duration-200 ease-out rounded-full border bg-popover px-3 py-1.5 text-xs text-muted-foreground shadow-sm">Draw a loop around handwriting to move, recolor or delete it</p>;
    }
    const isSelected = (id: string) => selected.includes(id);
    return (
        <Bar label="Selected ink">
            <Colors colors={INK.pen.colors} onPick={(color) => changeInk(strokes.map((stroke) => (isSelected(stroke.id) ? { ...stroke, color } : stroke)))} />
            <Divider />
            <ToolButton
                size="sm"
                icon={<Copy className="size-4" />}
                label="Duplicate"
                onClick={() => {
                    const copies = strokes.filter((stroke) => isSelected(stroke.id)).map((stroke) => ({ ...moveStroke(stroke, 24, 24), id: crypto.randomUUID() }));
                    changeInk([...strokes, ...copies]);
                    setSelected(copies.map((stroke) => stroke.id));
                }}
            />
            <ToolButton
                size="sm"
                icon={<Trash2 className="size-4" />}
                label="Delete"
                shortcut="Del"
                onClick={() => {
                    changeInk(strokes.filter((stroke) => !isSelected(stroke.id)));
                    setSelected([]);
                }}
            />
        </Bar>
    );
}
