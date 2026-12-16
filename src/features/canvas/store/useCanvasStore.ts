import { create } from 'zustand';
import { toast } from 'sonner';
import { v4 as uuidv4 } from 'uuid';
import { Layer, Color, Tool, ShapeType } from '@/features/canvas/types';
import { GuideLine } from '@/features/canvas/utils/snapping';
import { STUDY_BOARD_ID } from '@/features/canvas/lib/study-board';
import { StudyJournal, type StudyStatus } from '@/features/canvas/lib/study-journal';

const studyEnabled = process.env.NEXT_PUBLIC_STUDY_AUTOSAVE_ENABLED === 'true';
let studyJournal: StudyJournal | null = null;
let studyOpening: Promise<{ layers: Layer[]; backgroundColor: string }> | null = null;

// Throttling mechanism for drawing updates to prevent network spam
let updateTimeout: NodeJS.Timeout | null = null;
let pendingUpdates: Record<string, Partial<Layer>> = {};

const getOrCreateGuestId = () => {
    if (typeof window === 'undefined') return 'guest-ssr';
    let id = sessionStorage.getItem('kidraw_guest_id');
    if (!id) {
        id = `guest-${Math.random().toString(36).substring(2, 11)}`;
        sessionStorage.setItem('kidraw_guest_id', id);
    }
    return id;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const broadcastUpdate = async (boardId: string | null, payload: any) => {
    if (!boardId) return;
    try {
        const guestId = getOrCreateGuestId();
        console.log('[DEBUG] broadcasting drawing update:', payload.type, payload);
        const res = await fetch(`/api/board/${boardId}/presence?guestId=${guestId}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
        });
        if (!res.ok) {
            console.error('[DEBUG] broadcast POST returned error status:', res.status);
        }
    } catch (err) {
        console.error('Failed to broadcast canvas update:', err);
    }
};

const throttledBroadcastUpdate = (boardId: string | null, id: string, attributes: Partial<Layer>) => {
    if (!boardId) return;
    pendingUpdates[id] = { ...pendingUpdates[id], ...attributes };

    if (updateTimeout) return;

    updateTimeout = setTimeout(() => {
        const payload = {
            type: 'draw-update-batch',
            updates: Object.entries(pendingUpdates).map(([key, val]) => ({ id: key, attributes: val }))
        };
        pendingUpdates = {};
        updateTimeout = null;
        broadcastUpdate(boardId, payload);
    }, 85); // Send updates every ~85ms
};

let autoSaveTimeout: NodeJS.Timeout | null = null;

interface CanvasState {
    activeTool: Tool;
    activeColor: Color;
    backgroundColor: string;
    layers: Layer[];
    isDrawing: boolean;
    isSaving: boolean;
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
    clearAutoSave: () => void;

    // Canvas Management Actions
    saveHistory: () => void;
    undo: () => void;
    redo: () => void;
    jumpToHistoryStep: (step: number) => void;
    clear: () => void;
    saveToCloud: (boardId: string, snapshot?: { layers: Layer[]; backgroundColor: string }) => Promise<void>;
    loadFromCloud: (boardId: string) => Promise<void>;
    
    getThumbnailFn?: () => string | null;
    setGetThumbnailFn: (fn: () => string | null) => void;
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
    activeTool: 'pen',
    activeColor: '#000000',
    backgroundColor: '#f8fafc',
    layers: [],
    boardGeneration: 0,
    isDrawing: false,
    isSaving: false,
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
            if (autoSaveTimeout) {
                clearTimeout(autoSaveTimeout);
                autoSaveTimeout = null;
            }
            set({
                boardId: id,
                boardGeneration: boardGeneration + 1,
                selectedLayerIds: [],
                selectedLayerId: null,
                studyStatus: null,
            });
        }
    },
    clearAutoSave: () => {
        if (autoSaveTimeout) {
            clearTimeout(autoSaveTimeout);
            autoSaveTimeout = null;
        }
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
    toggleLock: () => set((state) => ({ isLocked: !state.isLocked, selectedLayerId: null })),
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

    addLayers: (newLayers) => set((state) => ({ layers: [...state.layers, ...newLayers] })),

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
        const { layers, history, historyStep, boardId, boardGeneration, saveToCloud, backgroundColor } = get();
        // Remove any "future" history if we undo it and then drew something new
        const newHistory = history.slice(0, historyStep + 1);
        newHistory.push([...layers]);

        set({
            history: newHistory,
            historyStep: newHistory.length - 1,
        });

        // Auto-save debounced with generation scoping and immutable snapshot (prevents F05)
        if (boardId) {
            if (studyEnabled && boardId === STUDY_BOARD_ID) {
                if (studyJournal) studyJournal.save({ layers, backgroundColor });
                else set({ studyStatus: 'error' });
                return;
            }
            if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
            const currentGen = boardGeneration;
            const targetBoardId = boardId;
            const capturedLayers = [...layers];
            const capturedBg = backgroundColor;

            autoSaveTimeout = setTimeout(() => {
                const current = get();
                if (current.boardId === targetBoardId && current.boardGeneration === currentGen) {
                    saveToCloud(targetBoardId, {
                        layers: capturedLayers,
                        backgroundColor: capturedBg,
                    });
                }
            }, 3000);
        }
    },

    undo: () => {
        const { historyStep, history } = get();
        if (historyStep > 0) {
            set({
                historyStep: historyStep - 1,
                layers: history[historyStep - 1],
            });
            if (studyEnabled && get().boardId === STUDY_BOARD_ID) studyJournal?.save({ layers: get().layers, backgroundColor: get().backgroundColor });
        }
    },

    redo: () => {
        const { historyStep, history } = get();
        if (historyStep < history.length - 1) {
            set({
                historyStep: historyStep + 1,
                layers: history[historyStep + 1],
            });
            if (studyEnabled && get().boardId === STUDY_BOARD_ID) studyJournal?.save({ layers: get().layers, backgroundColor: get().backgroundColor });
        }
    },

    jumpToHistoryStep: (step: number) => {
        const { history } = get();
        if (step >= 0 && step < history.length) {
            set({
                historyStep: step,
                layers: history[step],
            });
            if (studyEnabled && get().boardId === STUDY_BOARD_ID) studyJournal?.save({ layers: get().layers, backgroundColor: get().backgroundColor });
        }
    },

    clear: () => {
        set({ layers: [] });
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
        
        get().saveHistory();
    },

    saveToCloud: async (boardId: string, snapshot?: { layers: Layer[]; backgroundColor: string }) => {
        const current = get();
        if (current.boardId !== boardId) {
            // Safety guard: Store has switched boards; do not save to old board (F05)
            return;
        }

        if (studyEnabled && boardId === STUDY_BOARD_ID) {
            if (studyJournal) studyJournal.save(snapshot ?? { layers: current.layers, backgroundColor: current.backgroundColor });
            else set({ studyStatus: 'error' });
            return;
        }

        set({ isSaving: true });
        try {
            const layers = snapshot ? snapshot.layers : current.layers;
            const backgroundColor = snapshot ? snapshot.backgroundColor : current.backgroundColor;
            const { getThumbnailFn } = get();
            
            let thumbnail: string | undefined = undefined;
            if (getThumbnailFn) {
                try {
                    thumbnail = getThumbnailFn() || undefined;
                } catch (e) {
                    console.error('Failed to generate thumbnail', e);
                }
            }

            const res = await fetch(`/api/board/${boardId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ layers, backgroundColor, thumbnail }),
            });

            if (!res.ok) throw new Error('Server rejected save');
        } catch (error) {
            console.error('Failed to save:', error);
            toast.error('Failed to auto-save to cloud.');
        } finally {
            set({ isSaving: false });
        }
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
                    isReadOnly: false, permissionRole: 'owner' });
            } catch (error) {
                if (get().boardId !== boardId || get().boardGeneration !== requestGen) return;
                studyJournal?.close();
                studyJournal = null;
                studyOpening = null;
                set({ studyStatus: 'error', isReadOnly: true });
                console.error('Could not open study journal', error);
                toast.error('Could not open the study board journal.');
            }
            return;
        }
        try {
            const res = await fetch(`/api/board/${boardId}`);
            if (res.status === 403) {
                toast.error("You don't have permission to view this board.");
                window.location.href = '/';
                return;
            }
            if (res.status === 404) {
                toast.error("Board not found.");
                set({ isReadOnly: true });
                return;
            }
            if (!res.ok) {
                toast.error("Failed to load board.");
                set({ isReadOnly: true });
                return;
            }
            const data = await res.json();
            // Discard response if board navigation changed while fetching (F09)
            if (get().boardId !== boardId || get().boardGeneration !== requestGen) {
                return;
            }
            if (data) {
                set({
                    layers: data.layers || [],
                    backgroundColor: data.backgroundColor || '#ffffff',
                    boardTitle: data.title || 'Untitled Board',
                    history: [data.layers || []],
                    historyStep: 0,
                    isReadOnly: data.isReadOnly || false,
                    permissionRole: data.isReadOnly ? 'viewer' : 'editor',
                    authorId: data.authorId || null,
                    isPublic: data.isPublic || false,
                    publicRole: data.publicRole || 'viewer',
                });
            }
        } catch (error) {
            console.error('Failed to load:', error);
            toast.error('Failed to connect to board service.');
        }
    },

    setBoardTitle: (title: string) => set({ boardTitle: title }),
}));
