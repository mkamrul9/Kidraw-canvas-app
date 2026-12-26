'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { undoDepth } from '@tiptap/pm/history';
import { noteExtensions } from '../lib/extensions';
import { useNotebookStore, type OpenPage } from '../store/useNotebookStore';
import { useNoteTools } from '../store/useNoteTools';
import type { Stroke } from '../types';
import InkLayer, { type Viewport } from './InkLayer';

/** What the toolbars need from the page on screen. */
export type PageControls = {
    editor: Editor;
    canUndo: boolean;
    canRedo: boolean;
    undo: () => void;
    redo: () => void;
    selected: string[];
    setSelected: (ids: string[]) => void;
    changeInk: (strokes: Stroke[]) => void;
};

type Step = { kind: 'text' } | { kind: 'ink'; before: Stroke[]; after: Stroke[] };
const MAX_STEPS = 200;

type Props = { pageId: string; page: OpenPage; backgroundUrl?: string; viewport: Viewport; onControls: (controls: PageControls | null) => void };

export default function PageEditor({ pageId, page, backgroundUrl, viewport, onControls }: Props) {
    const update = useNotebookStore((state) => state.update);
    const tool = useNoteTools((state) => state.tool);
    const [selected, setSelected] = useState<string[]>([]);
    // Typing and ink share one history, so Undo always takes back the last thing done.
    const [history, setHistory] = useState<{ done: Step[]; undone: Step[] }>({ done: [], undone: [] });
    const depth = useRef(0);
    const replaying = useRef(false);

    const record = useCallback((step: Step) => setHistory(({ done }) => ({ done: [...done, step].slice(-MAX_STEPS), undone: [] })), []);

    const editor = useEditor({
        extensions: noteExtensions,
        content: page.content,
        immediatelyRender: false,
        editorProps: { attributes: { class: 'note-text', 'aria-label': 'Page text' } },
        onUpdate: ({ editor }) => update(pageId, { content: editor.getJSON() }),
        onTransaction: ({ editor }) => {
            const next = undoDepth(editor.state);
            if (next > depth.current && !replaying.current) record({ kind: 'text' });
            depth.current = next;
        },
    });

    // Text merged in from another device.
    const shownMerge = useRef(page.merged);
    useEffect(() => {
        if (!editor || shownMerge.current === page.merged) return;
        shownMerge.current = page.merged;
        replaying.current = true;
        editor.chain().setMeta('addToHistory', false).setContent(page.content, { emitUpdate: false }).run();
        replaying.current = false;
    }, [editor, page.merged, page.content]);

    useEffect(() => void editor?.setEditable(tool === 'type', false), [editor, tool]);

    const changeInk = useCallback((after: Stroke[]) => {
        const before = useNotebookStore.getState().open[pageId]?.strokes;
        if (!before) return;
        update(pageId, { strokes: after });
        record({ kind: 'ink', before, after });
    }, [pageId, update, record]);

    const replay = useCallback((direction: 'undo' | 'redo') => {
        if (!editor) return;
        const from = direction === 'undo' ? history.done : history.undone;
        const step = from.at(-1);
        if (!step) return;
        if (step.kind === 'text') {
            replaying.current = true;
            if (direction === 'undo') editor.commands.undo();
            else editor.commands.redo();
            replaying.current = false;
        } else {
            // Apply the difference rather than the old list, so ink merged in from another device stays.
            const [source, target] = direction === 'undo' ? [step.after, step.before] : [step.before, step.after];
            const targetIds = new Map(target.map((stroke) => [stroke.id, stroke]));
            const sourceIds = new Set(source.map((stroke) => stroke.id));
            const current = useNotebookStore.getState().open[pageId]?.strokes ?? [];
            const currentIds = new Set(current.map((stroke) => stroke.id));
            update(pageId, {
                strokes: [
                    ...current.filter((stroke) => !sourceIds.has(stroke.id) || targetIds.has(stroke.id)).map((stroke) => targetIds.get(stroke.id) ?? stroke),
                    ...target.filter((stroke) => !currentIds.has(stroke.id) && !sourceIds.has(stroke.id)),
                ],
            });
            setSelected([]);
        }
        setHistory(({ done, undone }) =>
            direction === 'undo' ? { done: done.slice(0, -1), undone: [...undone, step] } : { done: [...done, step], undone: undone.slice(0, -1) }
        );
    }, [editor, history, pageId, update]);
    const undo = useCallback(() => replay('undo'), [replay]);
    const redo = useCallback(() => replay('redo'), [replay]);

    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            const key = event.key.toLowerCase();
            const target = event.target as HTMLElement;
            if (!(event.ctrlKey || event.metaKey) || (key !== 'z' && key !== 'y') || target.closest('input, textarea, [role="dialog"]')) return;
            event.preventDefault();
            event.stopPropagation();
            if (key === 'y' || event.shiftKey) redo();
            else undo();
        };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [undo, redo]);

    // Ink selected with the lasso makes no sense once another tool is picked.
    const selection = tool === 'lasso' ? selected : NOTHING;
    useEffect(() => {
        if (!editor) return;
        onControls({ editor, canUndo: history.done.length > 0, canRedo: history.undone.length > 0, undo, redo, selected: selection, setSelected, changeInk });
    }, [editor, history, undo, redo, selection, changeInk, onControls]);
    useEffect(() => () => onControls(null), [onControls]);

    return (
        <div className="note-page shadow-md ring-1 ring-black/5" data-paper={page.paper} data-background={backgroundUrl ? '' : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {backgroundUrl && <img src={backgroundUrl} alt="Imported page" className="block min-h-96 w-full" draggable={false} />}
            <EditorContent editor={editor} className="relative grid" />
            <InkLayer strokes={page.strokes} selected={selection} onSelect={setSelected} onChange={changeInk} viewport={viewport} />
        </div>
    );
}

const NOTHING: string[] = [];
