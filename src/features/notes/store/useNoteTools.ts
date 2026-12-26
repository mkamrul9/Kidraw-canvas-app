import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type NoteTool = 'type' | 'pen' | 'highlighter' | 'eraser' | 'lasso';

type NoteTools = {
    tool: NoteTool;
    pen: { color: string; size: number };
    highlighter: { color: string; size: number };
    eraserSize: number;
    /** null: decide by itself. Fingers draw until a stylus is used, then they scroll. */
    fingerDraws: boolean | null;
    stylusSeen: boolean;
    sidebarOpen: boolean;
    setTool: (tool: NoteTool) => void;
    setInk: (tool: 'pen' | 'highlighter', ink: Partial<{ color: string; size: number }>) => void;
    set: (values: Partial<Pick<NoteTools, 'eraserSize' | 'fingerDraws' | 'stylusSeen' | 'sidebarOpen'>>) => void;
};

/** Tool choices, remembered on this device. */
export const useNoteTools = create<NoteTools>()(
    persist(
        (set) => ({
            tool: 'type',
            pen: { color: '#1e293b', size: 4 },
            highlighter: { color: '#facc15', size: 20 },
            eraserSize: 24,
            fingerDraws: null,
            stylusSeen: false,
            sidebarOpen: true,
            setTool: (tool) => set({ tool }),
            setInk: (tool, ink) => set((state) => ({ [tool]: { ...state[tool], ...ink } })),
            set: (values) => set(values),
        }),
        { name: 'kidraw:note-tools' }
    )
);
