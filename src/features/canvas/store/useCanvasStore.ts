import { create } from 'zustand';
import { toast } from 'sonner';
import { v4 as uuidv4 } from 'uuid';
import { Layer, Color, Tool, ShapeType } from '@/features/canvas/types';
import { GuideLine } from '@/features/canvas/utils/snapping';
import { STUDY_BOARD_ID } from '@/features/canvas/lib/study-board';
import { BoardSync } from '@/features/canvas/lib/board-sync';
import { applyChanges, diffLayers, type LayerChanges } from '@/features/canvas/lib/board-merge';
import { getClientId } from '@/features/canvas/lib/client-id';
import { usePresenceStore } from '@/features/canvas/store/usePresenceStore';
import type { SaveStatus } from '@/shared/lib/save-queue';
import { StudyJournal, type StudyStatus, type ConflictReview } from '@/features/canvas/lib/study-journal';

const studyEnabled = process.env.NEXT_PUBLIC_STUDY_AUTOSAVE_ENABLED === 'true';
let studyJournal: StudyJournal | null = null;
let studyOpening: Promise<{ layers: Layer[]; backgroundColor: string }> | null = null;

// Throttling mechanism for drawing updates to prevent network spam
let updateTimeout: NodeJS.Timeout | null = null;
let pendingUpdates: Record<string, Partial<Layer>> = {};

type BoardUpdate =
    | { type: 'draw-add'; layer: Layer }
    | { type: 'draw-remove'; id: string }
    | { type: 'draw-update-batch'; updates: { id: string; attributes: Partial<Layer> }[] }
    | ({ type: 'draw-sync' } & LayerChanges);

/** Shows a change to other people on the board right away. Autosave is what makes it permanent. */
const broadcastUpdate = (boardId: string | null, payload: BoardUpdate) => {
    if (!boardId || Object.keys(usePresenceStore.getState().others).length === 0) return;
    fetch(`/api/board/${boardId}/presence?clientId=${getClientId()}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    }).catch(() => {
        // Others still get the change when it is saved.
    });
};

const MAX_HISTORY = 100;

const throttledBroadcastUpdate = (boardId: string | null, id: string, attributes: Partial<Layer>) => {
    if (!boardId) return;
    pendingUpdates[id] = { ...pendingUpdates[id], ...attributes };

    if (updateTimeout) return;

    updateTimeout = setTimeout(() => {
        const payload: BoardUpdate = {
            type: 'draw-update-batch',
            updates: Object.entries(pendingUpdates).map(([key, val]) => ({ id: key, attributes: val }))
        };
        pendingUpdates = {};
        updateTimeout = null;
        broadcastUpdate(boardId, payload);
    }, 85); // Send updates every ~85ms
};

let boardSync: BoardSync | null = null;

export type LoadState = 'loading' | 'ready' | 'missing' | 'forbidden' | 'signed-out' | 'error';

interface CanvasState {
    activeTool: Tool;
    activeColor: Color;
    backgroundColor: string;
    layers: Layer[];
    isDrawing: boolean;
    saveStatus: SaveStatus;
    loadState: LoadState;
    studyStatus: StudyStatus | null;
    boardId: string | null;
    boardTitle: string;
    activeDashPattern: number[];
    activeFontFamily: string;
    selectedLayerId: string | null;
    selectedLayerIds: string[];
    bgPattern: 'solid' | 'dotted' | 'grid';
    activeEraserType: 'eraser' | 'object-eraser';
    eraserSize: number;
    customColors: string[];
    camera: { x: number; y: number };
    zoom: number;
    isLocked: boolean;
    activeShape: ShapeType;
    penSize: number;
    activeOpacity: number;
    isSketchMode: boolean;
    isPresenting: boolean;
    isReadOnly: boolean;
    activeRoughness: number;
    activeBowing: number;
    permissionRole: 'owner' | 'editor' | 'viewer';
    activeGuides: GuideLine[];

    followedUserId: string | null;
    setFollowedUserId: (id: string | null) => void;

    // History State
    history: Layer[][];
    historyStep: number;

    exportCodeContent: string | null;
    exportType: 'react' | 'mermaid' | null;
    setExportCodeContent: (code: string | null, type?: 'react' | 'mermaid' | null) => void;
    setActiveGuides: (guides: GuideLine[]) => void;

    setActiveTool: (tool: Tool) => void;
    setActiveColor: (color: Color) => void;
    setBackgroundColor: (color: string) => void;
    setIsDrawing: (isDrawing: boolean) => void;
    setBoardId: (id: string) => void;
    setBoardTitle: (title: string) => void;
    setSelectedLayerId: (id: string | null) => void;
    setSelectedLayerIds: (ids: string[]) => void;
    
    isSearchOpen: boolean;
    setIsSearchOpen: (isOpen: boolean) => void;

    setBgPattern: (pattern: 'solid' | 'dotted' | 'grid') => void;
    setActiveDashPattern: (pattern: number[]) => void;
    setActiveFontFamily: (fontFamily: string) => void;
    setActiveEraserType: (type: 'eraser' | 'object-eraser') => void;
    setEraserSize: (size: number) => void;
    addCustomColor: (color: string) => void;
    removeLayer: (id: string, isRemote?: boolean) => void;
    setCamera: (pos: { x: number; y: number }) => void;
    setZoom: (zoom: number) => void;
    toggleLock: () => void;
    setActiveShape: (shape: ShapeType) => void;
    setPenSize: (size: number) => void;
    setOpacity: (opacity: number) => void;
    toggleSketchMode: () => void;
    setIsPresenting: (presenting: boolean) => void;
    setIsReadOnly: (readOnly: boolean) => void;
    setActiveRoughness: (roughness: number) => void;
    setActiveBowing: (bowing: number) => void;
    setPermissionRole: (role: 'owner' | 'editor' | 'viewer') => void;

    addLayer: (layer: Layer, isRemote?: boolean) => void;
    addLayers: (layers: Layer[]) => void;
    updateLayer: (id: string, newAttributes: Partial<Layer>, isRemote?: boolean) => void;

    // Layer Ordering Actions
    bringToFront: (id: string) => void;
    sendToBack: (id: string) => void;
    bringForward: (id: string) => void;
    sendBackward: (id: string) => void;

    // Grouping
    groupLayers: (ids: string[]) => void;
    ungroupLayers: (groupId: string) => void;

    authorId: string | null;
    isPublic: boolean;
    publicRole: string;
    setShareSettings: (isPublic: boolean, role: string) => void;

    // Alignment
    alignSelectedLayers: (alignmentType: 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'distribute-h' | 'distribute-v') => void;

    boardGeneration: number;
    /** Leave the board: finish saving in the background and forget it. */
    leaveBoard: () => void;
    /** Merge in anything others saved since we last looked. */
    refreshFromCloud: (revision?: number) => void;
    /** Save at once, e.g. when the page is being hidden. */
    suspendBoard: () => void;
    hasUnsavedChanges: () => boolean;
    /** Apply changes made by someone else, without making them part of this person's undo. */
    applyRemote: (changes: LayerChanges) => void;
    applyRemotePatches: (patches: { id: string; attributes: Partial<Layer> }[]) => void;
    deleteLayers: (ids: string[]) => void;
    duplicateLayers: (ids: string[]) => void;
    /** Swap the whole board, as one undoable step. */
    replaceLayers: (layers: Layer[]) => void;

    // Canvas Management Actions
    saveHistory: () => void;
    undo: () => void;
    redo: () => void;
    jumpToHistoryStep: (step: number) => void;
    clear: () => void;
    saveToCloud: (boardId: string) => Promise<void>;
    loadFromCloud: (boardId: string) => Promise<void>;
    
    getThumbnailFn?: () => string | null;
    setGetThumbnailFn: (fn: () => string | null) => void;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
    activeTool: 'select',
    activeColor: '#000000',
    backgroundColor: '#f8fafc',
    layers: [],
    boardGeneration: 0,
    isDrawing: false,
    saveStatus: 'saved',
    loadState: 'loading',
    studyStatus: null,
    boardId: null,
    boardTitle: 'Untitled Board',
    activeDashPattern: [],
    activeFontFamily: 'sans-serif',
    activeGuides: [],
    selectedLayerId: null,
    selectedLayerIds: [],
    isSearchOpen: false,
    bgPattern: 'dotted',
    activeEraserType: 'eraser',
    eraserSize: 20,
    customColors: [],
    camera: { x: 0, y: 0 },
    zoom: 1,
    isLocked: false,
    activeShape: 'rectangle',
    penSize: 4,
    activeOpacity: 1,
    isSketchMode: false,
    isPresenting: false,
    isReadOnly: false,
    activeRoughness: 1.5,
    activeBowing: 1,
    permissionRole: 'owner',

    followedUserId: null,

    history: [[]], // Start with one empty state
    historyStep: 0,

    authorId: null,
    isPublic: false,
    publicRole: 'viewer',
    
    setShareSettings: (isPublic, role) => set({ isPublic, publicRole: role }),

    exportCodeContent: null,
    exportType: null,
    setExportCodeContent: (code, type = 'react') => set({ exportCodeContent: code, exportType: type }),
    setActiveGuides: (guides) => set({ activeGuides: guides }),

    getThumbnailFn: undefined,
    setGetThumbnailFn: (fn) => set({ getThumbnailFn: fn }),

    setActiveTool: (tool) => set({ activeTool: tool }),
    setActiveColor: (color) => {
        set({ activeColor: color });
        const { selectedLayerIds, layers, updateLayer, saveHistory } = get();
        if (selectedLayerIds.length > 0) {
            selectedLayerIds.forEach(id => {
                const layer = layers.find((l) => l.id === id);
                if (layer) {
                    const updates: Partial<Layer> = { fill: color };
                    if (layer.type === 'pen' || layer.type === 'straight-line') {
                        updates.stroke = color;
                    }
                    updateLayer(id, updates);
                }
            });
            saveHistory();
        }
    },
    setBackgroundColor: (color) => set({ backgroundColor: color }),
    setIsDrawing: (isDrawing) => set({ isDrawing }),
    setBoardId: (id) => {
        const { boardId, boardGeneration } = get();
        if (boardId !== id) {
            studyJournal?.close();
            studyJournal = null;
            studyOpening = null;
            boardSync?.close();
            boardSync = null;
            set({
                boardId: id,
                boardGeneration: boardGeneration + 1,
                // Never show or save one board's content under another board's id.
                layers: [],
                history: [[]],
                historyStep: 0,
                boardTitle: '',
                saveStatus: 'saved',
                loadState: 'loading',
                camera: { x: 0, y: 0 },
                zoom: 1,
                activeTool: 'select',
                isLocked: false,
                isPresenting: false,
                followedUserId: null,
                selectedLayerIds: [],
                selectedLayerId: null,
                studyStatus: null,
            });
        }
    },
    leaveBoard: () => {
        studyJournal?.close();
        studyJournal = null;
        studyOpening = null;
        boardSync?.close();
        boardSync = null;
        set((state) => ({
            boardId: null, boardGeneration: state.boardGeneration + 1, layers: [], history: [[]], historyStep: 0,
            selectedLayerIds: [], selectedLayerId: null, studyStatus: null, isPresenting: false, followedUserId: null,
        }));
    },
    refreshFromCloud: (revision) => {
        if (revision === undefined) void boardSync?.pull();
        else boardSync?.noticeRevision(revision);
    },
    suspendBoard: () => boardSync?.suspend(),
    hasUnsavedChanges: () => boardSync?.dirty ?? false,

    applyRemote: (changes) => set((state) => ({
        layers: applyChanges(state.layers, changes),
        history: state.history.map((step) => applyChanges(step, changes)),
    })),
    applyRemotePatches: (patches) => {
        const byId = new Map(patches.map((patch) => [patch.id, patch.attributes]));
        const patch = (layers: Layer[]) =>
            layers.map((layer) => (byId.has(layer.id) ? { ...layer, ...byId.get(layer.id) } : layer));
        set((state) => ({ layers: patch(state.layers), history: state.history.map(patch) }));
    },

    deleteLayers: (ids) => {
        const { layers, boardId, isReadOnly } = get();
        if (isReadOnly) return;
        const doomed = new Set(layers.filter((layer) => ids.includes(layer.id) && !layer.isLocked).map((layer) => layer.id));
        // Deleting a group deletes what is in it.
        layers.forEach((layer) => {
            if (layer.parentId && doomed.has(layer.parentId)) doomed.add(layer.id);
        });
        if (!doomed.size) return;
        set({
            layers: layers.filter((layer) => !doomed.has(layer.id)),
            selectedLayerIds: [],
            selectedLayerId: null,
        });
        broadcastUpdate(boardId, { type: 'draw-sync', upserts: [], removes: [...doomed] });
        get().saveHistory();
    },
    replaceLayers: (next) => {
        if (get().isReadOnly) return;
        const changes = diffLayers(get().layers, next);
        set({ layers: next, selectedLayerIds: [], selectedLayerId: null });
        broadcastUpdate(get().boardId, { type: 'draw-sync', ...changes });
        get().saveHistory();
    },
    duplicateLayers: (ids) => {
        const { layers, isReadOnly } = get();
        if (isReadOnly) return;
        const source = layers.filter((layer) => ids.includes(layer.id) || (layer.parentId && ids.includes(layer.parentId)));
        if (!source.length) return;
        const newIds = new Map(source.map((layer) => [layer.id, uuidv4()]));
        const top = layers.reduce((max, layer) => Math.max(max, layer.zIndex || 0), 0);
        const copies = structuredClone(source).map((layer, index) => ({
            ...layer,
            id: newIds.get(layer.id)!,
            parentId: layer.parentId ? newIds.get(layer.parentId) ?? layer.parentId : undefined,
            isLocked: false,
            zIndex: top + 1 + index,
            x: layer.x + 20,
            y: layer.y + 20,
        }));
        get().addLayers(copies);
        get().setSelectedLayerIds(ids.map((id) => newIds.get(id)).filter((id): id is string => Boolean(id)));
        get().saveHistory();
    },
    setSelectedLayerId: (id) => set({ selectedLayerIds: id ? [id] : [], selectedLayerId: id }),
    setSelectedLayerIds: (ids) => set({ selectedLayerIds: ids, selectedLayerId: ids.length > 0 ? ids[0] : null }),
    
    setIsSearchOpen: (isOpen) => set({ isSearchOpen: isOpen }),

    setBgPattern: (pattern) => set({ bgPattern: pattern }),
    setActiveDashPattern: (pattern) => {
        set({ activeDashPattern: pattern });
        const { selectedLayerIds, layers, updateLayer, saveHistory } = get();
        if (selectedLayerIds.length > 0) {
            selectedLayerIds.forEach(id => updateLayer(id, { dashPattern: pattern }));
            saveHistory();
        }
    },
    setActiveFontFamily: (fontFamily) => {
        set({ activeFontFamily: fontFamily });
        const { selectedLayerIds, layers, updateLayer, saveHistory } = get();
        if (selectedLayerIds.length > 0) {
            selectedLayerIds.forEach(id => {
                const layer = layers.find(l => l.id === id);
                if (layer && (layer.type === 'text' || layer.type === 'sticky')) {
                    updateLayer(id, { fontFamily });
                }
            });
            saveHistory();
        }
    },
    setActiveEraserType: (type) => set({ activeEraserType: type, activeTool: type }),
    setEraserSize: (size) => set({ eraserSize: size }),
    addCustomColor: (color) => set((state) => {
        const newColors = [color, ...state.customColors.filter((current) => current !== color)].slice(0, 5);
        return { customColors: newColors };
    }),
    removeLayer: (id, isRemote = false) => {
        set((state) => ({
            layers: state.layers.filter((layer) => layer.id !== id),
        }));
        if (!isRemote) {
            broadcastUpdate(get().boardId, { type: 'draw-remove', id });
        }
    },
    setCamera: (pos) => set({ camera: pos }),
    setZoom: (zoom) => set({ zoom }),
    toggleLock: () => set((state) => ({ isLocked: !state.isLocked, selectedLayerId: null, selectedLayerIds: [] })),
    setActiveShape: (shape) => set({ activeShape: shape, activeTool: 'shape' }),
    setPenSize: (size) => set({ penSize: size }),
    setOpacity: (opacity) => {
        set({ activeOpacity: opacity });
        const { selectedLayerIds, updateLayer, saveHistory } = get();
        if (selectedLayerIds.length > 0) {
            selectedLayerIds.forEach(id => updateLayer(id, { opacity }));
            saveHistory();
        }
    },
    toggleSketchMode: () => set((state) => ({ isSketchMode: !state.isSketchMode })),
    setIsPresenting: (presenting) => set({ isPresenting: presenting }),
    setIsReadOnly: (readOnly) => set({ isReadOnly: readOnly }),
    setActiveRoughness: (roughness) => {
        set({ activeRoughness: roughness });
        const { selectedLayerIds, updateLayer, saveHistory } = get();
        if (selectedLayerIds.length > 0) {
            selectedLayerIds.forEach(id => updateLayer(id, { roughness }));
            saveHistory();
        }
    },
    setActiveBowing: (bowing) => {
        set({ activeBowing: bowing });
        const { selectedLayerIds, updateLayer, saveHistory } = get();
        if (selectedLayerIds.length > 0) {
            selectedLayerIds.forEach(id => updateLayer(id, { bowing }));
            saveHistory();
        }
    },
    setPermissionRole: (role) => set({ permissionRole: role }),
    setFollowedUserId: (id) => set({ followedUserId: id }),

    addLayer: (layer, isRemote = false) => {
        const { layers } = get();
        if (layer.zIndex === undefined) {
            const maxZ = layers.reduce((max, l) => Math.max(max, l.zIndex || 0), 0);
            layer.zIndex = maxZ + 1;
        }
        set((state) => ({ layers: [...state.layers, layer] }));
        if (!isRemote) {
            broadcastUpdate(get().boardId, { type: 'draw-add', layer });
        }
    },

    addLayers: (newLayers) => {
        set((state) => ({ layers: [...state.layers, ...newLayers] }));
        broadcastUpdate(get().boardId, { type: 'draw-sync', upserts: newLayers, removes: [] });
    },

    updateLayer: (id, newAttributes, isRemote = false) => {
        set((state) => ({
            layers: state.layers.map((layer) =>
                layer.id === id ? { ...layer, ...newAttributes } : layer
            )
        }));
        if (!isRemote) {
            throttledBroadcastUpdate(get().boardId, id, newAttributes);
        }
    },

    bringToFront: (id) => {
        const { layers, updateLayer, saveHistory } = get();
        const maxZ = layers.reduce((max, l) => Math.max(max, l.zIndex || 0), 0);
        updateLayer(id, { zIndex: maxZ + 1 });
        saveHistory();
    },

    sendToBack: (id) => {
        const { layers, updateLayer, saveHistory } = get();
        const minZ = layers.reduce((min, l) => Math.min(min, l.zIndex || 0), 0);
        updateLayer(id, { zIndex: minZ - 1 });
        saveHistory();
    },

    bringForward: (id) => {
        const { layers, updateLayer, saveHistory } = get();
        const layer = layers.find(l => l.id === id);
        if (!layer) return;
        const currentZ = layer.zIndex || 0;
        
        const aboveLayers = layers.filter(l => (l.zIndex || 0) > currentZ).sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
        if (aboveLayers.length === 0) return;
        
        const nextLayer = aboveLayers[0];
        const nextNextLayer = aboveLayers[1];
        
        const newZ = nextNextLayer ? ((nextLayer.zIndex || 0) + (nextNextLayer.zIndex || 0)) / 2 : (nextLayer.zIndex || 0) + 1;
        updateLayer(id, { zIndex: newZ });
        saveHistory();
    },

    sendBackward: (id) => {
        const { layers, updateLayer, saveHistory } = get();
        const layer = layers.find(l => l.id === id);
        if (!layer) return;
        const currentZ = layer.zIndex || 0;
        
        const belowLayers = layers.filter(l => (l.zIndex || 0) < currentZ).sort((a, b) => (b.zIndex || 0) - (a.zIndex || 0));
        if (belowLayers.length === 0) return;
        
        const prevLayer = belowLayers[0];
        const prevPrevLayer = belowLayers[1];
        
        const newZ = prevPrevLayer ? ((prevLayer.zIndex || 0) + (prevPrevLayer.zIndex || 0)) / 2 : (prevLayer.zIndex || 0) - 1;
        updateLayer(id, { zIndex: newZ });
        saveHistory();
    },

    alignSelectedLayers: (alignmentType) => {
        const { layers, selectedLayerIds, updateLayer } = get();
        if (selectedLayerIds.length < 2) return;

        const selectedLayers = layers.filter(l => selectedLayerIds.includes(l.id));

        // Get bounding box of all selected layers
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        selectedLayers.forEach(l => {
            const w = l.width || 0;
            const h = l.height || 0;
            if (l.x < minX) minX = l.x;
            if (l.y < minY) minY = l.y;
            if (l.x + w > maxX) maxX = l.x + w;
            if (l.y + h > maxY) maxY = l.y + h;
        });

        const centerX = minX + (maxX - minX) / 2;
        const centerY = minY + (maxY - minY) / 2;

        if (alignmentType === 'distribute-h') {
            if (selectedLayers.length < 3) return;
            // Sort by X coordinate
            const sorted = [...selectedLayers].sort((a, b) => a.x - b.x);
            const first = sorted[0];
            const last = sorted[sorted.length - 1];
            const totalSpace = (last.x) - (first.x + (first.width || 0));
            
            // Sum up widths of all middle elements
            let middleWidths = 0;
            for (let i = 1; i < sorted.length - 1; i++) {
                middleWidths += sorted[i].width || 0;
            }

            const gap = (totalSpace - middleWidths) / (sorted.length - 1);
            
            let currentX = first.x + (first.width || 0) + gap;
            for (let i = 1; i < sorted.length - 1; i++) {
                updateLayer(sorted[i].id, { x: currentX });
                currentX += (sorted[i].width || 0) + gap;
            }
        } else if (alignmentType === 'distribute-v') {
            if (selectedLayers.length < 3) return;
            const sorted = [...selectedLayers].sort((a, b) => a.y - b.y);
            const first = sorted[0];
            const last = sorted[sorted.length - 1];
            const totalSpace = (last.y) - (first.y + (first.height || 0));
            
            let middleHeights = 0;
            for (let i = 1; i < sorted.length - 1; i++) {
                middleHeights += sorted[i].height || 0;
            }

            const gap = (totalSpace - middleHeights) / (sorted.length - 1);
            
            let currentY = first.y + (first.height || 0) + gap;
            for (let i = 1; i < sorted.length - 1; i++) {
                updateLayer(sorted[i].id, { y: currentY });
                currentY += (sorted[i].height || 0) + gap;
            }
        } else {
            selectedLayers.forEach(l => {
                const w = l.width || 0;
                const h = l.height || 0;
                
                switch (alignmentType) {
                    case 'left':
                        updateLayer(l.id, { x: minX });
                        break;
                    case 'center':
                        updateLayer(l.id, { x: centerX - w / 2 });
                        break;
                    case 'right':
                        updateLayer(l.id, { x: maxX - w });
                        break;
                    case 'top':
                        updateLayer(l.id, { y: minY });
                        break;
                    case 'middle':
                        updateLayer(l.id, { y: centerY - h / 2 });
                        break;
                    case 'bottom':
                        updateLayer(l.id, { y: maxY - h });
                        break;
                }
            });
        }
    },

    // Called only on MouseUp
    saveHistory: () => {
        const { layers, history, historyStep, boardId, backgroundColor, isReadOnly } = get();
        if (layers !== history[historyStep]) {
            // Remove any "future" history if we undo it and then drew something new
            const newHistory = [...history.slice(0, historyStep + 1), layers].slice(-MAX_HISTORY);
            set({ history: newHistory, historyStep: newHistory.length - 1 });
        }
        if (!boardId) return;
        if (studyEnabled && boardId === STUDY_BOARD_ID) {
            if (studyJournal) studyJournal.save({ layers, backgroundColor });
            else set({ studyStatus: 'error' });
            return;
        }
        if (!isReadOnly) boardSync?.touch();
    },

    undo: () => get().jumpToHistoryStep(get().historyStep - 1),

    redo: () => get().jumpToHistoryStep(get().historyStep + 1),

    jumpToHistoryStep: (step: number) => {
        const { history, layers, boardId, isReadOnly } = get();
        if (step < 0 || step >= history.length || isReadOnly) return;
        set({ historyStep: step, layers: history[step], selectedLayerIds: [], selectedLayerId: null });
        if (studyEnabled && boardId === STUDY_BOARD_ID) {
            studyJournal?.save({ layers: get().layers, backgroundColor: get().backgroundColor });
            return;
        }
        broadcastUpdate(boardId, { type: 'draw-sync', ...diffLayers(layers, history[step]) });
        boardSync?.touch();
    },

    clear: () => {
        const removes = get().layers.map((layer) => layer.id);
        set({ layers: [], selectedLayerIds: [], selectedLayerId: null });
        broadcastUpdate(get().boardId, { type: 'draw-sync', upserts: [], removes });
        get().saveHistory(); // Save the cleared state to history so we can undo a clear
    },

    groupLayers: (ids) => {
        const { layers } = get();
        const selected = layers.filter(l => ids.includes(l.id));
        if (selected.length < 2) return;

        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;

        selected.forEach(layer => {
            if (layer.type === 'pen' && layer.points) {
                for (let i = 0; i < layer.points.length; i += 2) {
                    minX = Math.min(minX, layer.points[i]);
                    minY = Math.min(minY, layer.points[i+1]);
                    maxX = Math.max(maxX, layer.points[i]);
                    maxY = Math.max(maxY, layer.points[i+1]);
                }
            } else {
                const w = Math.abs(layer.width || 0);
                const h = Math.abs(layer.height || 0);
                minX = Math.min(minX, layer.x);
                minY = Math.min(minY, layer.y);
                maxX = Math.max(maxX, layer.x + w);
                maxY = Math.max(maxY, layer.y + h);
            }
        });

        const groupId = uuidv4();
        const maxZ = layers.reduce((max, l) => Math.max(max, l.zIndex || 0), 0);
        
        const groupLayer = {
            id: groupId,
            type: 'group' as const,
            x: minX,
            y: minY,
            width: maxX - minX,
            height: maxY - minY,
            fill: 'transparent',
            zIndex: maxZ + 1,
        };

        set(state => ({
            layers: [
                ...state.layers.map(l => ids.includes(l.id) ? { ...l, parentId: groupId } : l),
                groupLayer
            ],
            selectedLayerIds: [groupId],
            selectedLayerId: groupId
        }));
        broadcastUpdate(get().boardId, { type: 'draw-sync', ...diffLayers(layers, get().layers) });
        
        get().saveHistory();
    },

    ungroupLayers: (groupId) => {
        const { layers } = get();
        const groupLayer = layers.find(l => l.id === groupId);
        if (!groupLayer || groupLayer.type !== 'group') return;

        const childrenIds = layers.filter(l => l.parentId === groupId).map(l => l.id);

        set(state => ({
            layers: state.layers.filter(l => l.id !== groupId).map(l => l.parentId === groupId ? { ...l, parentId: undefined } : l),
            selectedLayerIds: childrenIds,
            selectedLayerId: childrenIds[0] || null
        }));
        broadcastUpdate(get().boardId, { type: 'draw-sync', ...diffLayers(layers, get().layers) });
        
        get().saveHistory();
    },

    saveToCloud: async (boardId: string) => {
        const current = get();
        // Safety guard: Store has switched boards; do not save to old board (F05)
        if (current.boardId !== boardId) return;
        if (studyEnabled && boardId === STUDY_BOARD_ID) {
            if (studyJournal) studyJournal.save({ layers: current.layers, backgroundColor: current.backgroundColor });
            else set({ studyStatus: 'error' });
            return;
        }
        await boardSync?.flush();
    },

    loadFromCloud: async (boardId: string) => {
        const requestGen = get().boardGeneration;
        if (studyEnabled && boardId === STUDY_BOARD_ID) {
            set({ isReadOnly: true, studyStatus: 'opening' });
            try {
                if (!studyJournal) {
                    studyJournal = new StudyJournal(boardId, (status) => {
                        if (get().boardId === boardId && get().boardGeneration === requestGen) set({ studyStatus: status });
                    });
                    studyOpening = studyJournal.open();
                }
                const journal = studyJournal;
                const snapshot = await studyOpening!;
                if (get().boardId !== boardId || get().boardGeneration !== requestGen) { journal.close(); return; }
                set({ layers: snapshot.layers, backgroundColor: snapshot.backgroundColor,
                    history: [snapshot.layers], historyStep: 0, boardTitle: 'TSE Autosave Study - Synthetic Board',
                    isReadOnly: false, permissionRole: 'owner', loadState: 'ready' });
            } catch (error) {
                if (get().boardId !== boardId || get().boardGeneration !== requestGen) return;
                studyJournal?.close();
                studyJournal = null;
                studyOpening = null;
                set({ studyStatus: 'error', isReadOnly: true, loadState: 'ready' });
                console.error('Could not open study journal', error);
                toast.error('Could not open the study board journal.');
            }
            return;
        }
        const isCurrent = () => get().boardId === boardId && get().boardGeneration === requestGen;
        set({ loadState: 'loading' });
        try {
            const res = await fetch(`/api/board/${boardId}`, { cache: 'no-store' });
            if (!isCurrent()) return;
            if (!res.ok) {
                const states: Record<number, LoadState> = { 401: 'signed-out', 403: 'forbidden', 404: 'missing' };
                set({ isReadOnly: true, loadState: states[res.status] ?? 'error' });
                return;
            }
            const data = await res.json();
            const sync = new BoardSync(boardId, {
                read: () => {
                    const { layers, backgroundColor, bgPattern } = get();
                    return { layers, backgroundColor, bgPattern };
                },
                write: (content, changes) => {
                    get().applyRemote(changes);
                    set({ backgroundColor: content.backgroundColor, bgPattern: content.bgPattern as CanvasState['bgPattern'] });
                },
                onStatus: (status) => set({ saveStatus: status }),
                onBlocked: (message) => toast.error(message, { id: 'save-blocked' }),
                thumbnail: () => {
                    try {
                        return get().getThumbnailFn?.() ?? null;
                    } catch {
                        return null; // An image from another site can make the canvas unreadable.
                    }
                },
                clientId: getClientId(),
            });
            const remote = { layers: data.layers || [], backgroundColor: data.backgroundColor || '#ffffff', bgPattern: data.bgPattern || 'dotted' };
            const { content, recovered } = await sync.start(remote, data.revision, data.viewerId, !data.isReadOnly);
            // Discard response if board navigation changed while fetching (F09)
            if (!isCurrent()) return;
            boardSync?.close();
            boardSync = sync;
            set({
                layers: content.layers,
                backgroundColor: content.backgroundColor,
                bgPattern: content.bgPattern as CanvasState['bgPattern'],
                boardTitle: data.title || 'Untitled board',
                history: [content.layers],
                historyStep: 0,
                isReadOnly: data.isReadOnly || false,
                permissionRole: data.role || 'viewer',
                authorId: data.authorId || null,
                isPublic: data.isPublic || false,
                publicRole: data.publicRole || 'viewer',
                saveStatus: 'saved',
                loadState: 'ready',
            });
            if (recovered) {
                sync.touch();
                toast.success('Restored changes that had not been saved yet.');
            }
        } catch (error) {
            console.error('Failed to load:', error);
            if (isCurrent()) set({ isReadOnly: true, loadState: 'error' });
        }
    },

    setBoardTitle: (title: string) => set({ boardTitle: title }),
}));


export async function reviewStudyConflict(): Promise<ConflictReview> {
    if (!studyJournal) throw new Error('Study journal unavailable');
    return studyJournal.reviewConflict();
}

export async function resolveStudyConflict(review: ConflictReview, choices: Record<string, 'local' | 'cloud'>): Promise<void> {
    const journal = studyJournal;
    if (!journal) throw new Error('Study journal unavailable');
    const snapshot = await journal.resolveConflict(review, choices);
    if (journal !== studyJournal) throw new Error('Board changed');
    useCanvasStore.setState({ ...snapshot, history: [snapshot.layers], historyStep: 0,
        selectedLayerId: null, selectedLayerIds: [] });
}
