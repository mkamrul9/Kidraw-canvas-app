import { create } from 'zustand';

export type BoardPanel = 'library' | 'history' | 'shortcuts' | 'ai-diagram' | 'import-mermaid' | 'clear' | 'share' | null;

/** Which board dialog or side panel is open. Only one at a time. */
export const useBoardPanels = create<{ panel: BoardPanel; openPanel: (panel: BoardPanel) => void; closePanel: () => void }>((set) => ({
    panel: null,
    openPanel: (panel) => set({ panel }),
    closePanel: () => set({ panel: null }),
}));
