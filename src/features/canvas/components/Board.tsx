/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable react-hooks/preserve-manual-memoization */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable prefer-const */
'use client';

import { Stage, Layer as KonvaLayer, Rect, Line, Transformer, Circle, Group, Arrow } from 'react-konva';
import Konva from 'konva';
import { useEffect, useState, useRef, useCallback } from 'react';
import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { v4 as uuidv4 } from 'uuid';

import LayerRenderer from './LayerRenderer';
import { getBackgroundStyle } from '@/features/canvas/lib/background';
import { isPointInPolygon, getSnapPoints, getSnapPointCoords, SnapPoint } from '@/features/canvas/lib/geometry';
import { useCanvasExport } from '@/features/canvas/hooks/useCanvasExport';
import { ZOOM_MIN, ZOOM_MAX, LASER_FADE_INTERVAL_MS, COMMENT_WIDTH, COMMENT_HEIGHT, IMAGE_MAX_WIDTH, STICKY_WIDTH, STICKY_HEIGHT, DEFAULT_STICKY_FILL } from '@/features/canvas/constants';
import { getOrthogonalPath, getCurvedPath, getStraightPath, BoundingBox } from '@/features/canvas/utils/routing';
import { renderPDFPages } from '@/features/canvas/lib/pdf';
import { readImageFile } from '@/shared/lib/image';
import { safeUrl } from '@/shared/lib/safe-url';
import { fitView, getBounds } from '@/features/canvas/lib/fit-view';
import { toast } from 'sonner';
import { useSession } from 'next-auth/react';
import { Shapes, Loader2, Plus, ExternalLink } from 'lucide-react';
import CodeBlockOverlay from './CodeBlockOverlay';
import { exportToMermaid } from '@/features/canvas/lib/exportMermaid';
import IframeEmbedOverlay, { toEmbedUrl } from './IframeEmbedOverlay';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import CommentOverlay from './CommentOverlay';
import LiveCursors from './LiveCursors';
import CanvasContextMenu from './CanvasContextMenu';
import SummaryExplainerDrawer from './SummaryExplainerDrawer';
import CanvasSearch from './CanvasSearch';
import { usePresence } from '../hooks/usePresence';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import type { Layer } from '@/features/canvas/types';

/** Black is right for ink and lines, but a solid black box is a poor starting point. */
const DEFAULT_SHAPE_FILL = '#ddd6fe';
const FILLED_SHAPES = new Set<string>(['rectangle', 'ellipse', 'triangle', 'diamond', 'hexagon', 'star']);

/** Small picture of the whole board for the library, whatever part is on screen. */
function renderThumbnail(stage: Konva.Stage): string | null {
    const { layers, backgroundColor } = useCanvasStore.getState();
    const bounds = getBounds(layers);
    if (!bounds) return null;
    const WIDTH = 480;
    const HEIGHT = 300;
    const zoom = stage.scaleX();
    const box = {
        x: bounds.minX * zoom + stage.x() - 20,
        y: bounds.minY * zoom + stage.y() - 20,
        width: (bounds.maxX - bounds.minX) * zoom + 40,
        height: (bounds.maxY - bounds.minY) * zoom + 40,
    };
    // Shapes far outside the screen are not drawn, so stay within what is rendered.
    const left = Math.max(box.x, 0);
    const top = Math.max(box.y, 0);
    const width = Math.min(box.x + box.width, stage.width()) - left;
    const height = Math.min(box.y + box.height, stage.height()) - top;
    if (width < 1 || height < 1) return null;
    const transformers = stage.find('Transformer').filter((node) => node.isVisible());
    transformers.forEach((node) => node.hide());
    const scale = Math.min(WIDTH / width, HEIGHT / height, 1);
    const picture = stage.toCanvas({ x: left, y: top, width, height, pixelRatio: scale });
    transformers.forEach((node) => node.show());
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d')!;
    context.fillStyle = backgroundColor === 'transparent' ? '#ffffff' : backgroundColor;
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(picture, (WIDTH - picture.width) / 2, (HEIGHT - picture.height) / 2);
    return canvas.toDataURL('image/jpeg', 0.75);
}

export default function Board() {
    const [dimensions, setDimensions] = useState({ width: window.innerWidth, height: window.innerHeight });
    const [editingText, setEditingText] = useState<{ id: string; x: number; y: number; text: string } | null>(null);
    const [selectionBox, setSelectionBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
    const [lassoPoints, setLassoPoints] = useState<number[]>([]);
    const [laserPoints, setLaserPoints] = useState<number[]>([]);
    const [activeSnapPoint, setActiveSnapPoint] = useState<SnapPoint | null>(null);
    const [hoveredShapeId, setHoveredShapeId] = useState<string | null>(null);
    const [isDraggingFile, setIsDraggingFile] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
    const [embedPrompt, setEmbedPrompt] = useState<{ x: number; y: number } | null>(null);

    const { data: session } = useSession();
    const [cursorChat, setCursorChat] = useState<{ x: number; y: number; text: string; isOpen: boolean; isEditing: boolean } | null>(null);
    const cursorChatTimerRef = useRef<any>(null);
    const cursorChatInputRef = useRef<HTMLInputElement>(null);

    const {
        layers, activeTool, setActiveTool, activeShape, activeColor, backgroundColor, bgPattern,
        activeOpacity, isDrawing, setIsDrawing, activeGuides, addLayer, addLayers, updateLayer, removeLayer,
        saveHistory, selectedLayerIds, setSelectedLayerIds, selectedLayerId, setSelectedLayerId,
        eraserSize, penSize, camera, setCamera, zoom, setZoom, isLocked, boardId,
        isSketchMode, bringToFront, sendToBack, groupLayers, ungroupLayers, isReadOnly
    } = useCanvasStore();

    const { updateMyPresence } = usePresence(boardId);

    const stageRef = useRef<Konva.Stage>(null);
    const transformerRef = useRef<Konva.Transformer>(null);
    const currentShapeId = useRef<string | null>(null);
    const hoverTimeoutRef = useRef<any>(null);
    const lastTouchDistance = useRef<number | null>(null);
    const lastTouchCenter = useRef<{x: number, y: number} | null>(null);

    const processUploadedFile = useCallback(async (file: File, x: number, y: number) => {
        if (useCanvasStore.getState().isReadOnly) return;
        if (file.type.startsWith('image/')) {
            try {
                const { src, width: naturalWidth, height: naturalHeight } = await readImageFile(file);
                const scale = Math.min(1, IMAGE_MAX_WIDTH / naturalWidth);
                const width = naturalWidth * scale;
                const height = naturalHeight * scale;
                addLayer({
                    id: uuidv4(),
                    type: 'image',
                    x: x - width / 2,
                    y: y - height / 2,
                    width,
                    height,
                    fill: 'transparent',
                    src,
                    opacity: activeOpacity,
                });
                saveHistory();
            } catch (error) {
                toast.error(error instanceof Error ? error.message : 'This image could not be added.');
            }
        } else if (file.type === 'application/pdf') {
            try {
                setUploadProgress(0);
                const { pages, width, height } = await renderPDFPages(file, (pct) => {
                    setUploadProgress(pct);
                });
                
                if (pages.length > 0) {
                    addLayer({
                        id: uuidv4(),
                        type: 'pdf',
                        x: x - width / 2,
                        y: y - height / 2,
                        width,
                        height,
                        fill: 'transparent',
                        opacity: activeOpacity,
                        pdfPages: pages,
                        pdfPageIndex: 0,
                    });
                    saveHistory();
                }
            } catch (err) {
                console.error(err);
                toast.error('This PDF could not be opened.');
            } finally {
                setUploadProgress(null);
            }
        } else {
            toast.error('Only images and PDFs can be added here.');
        }
    }, [activeOpacity, addLayer, saveHistory]);

    const resetCursorChatTimer = useCallback((durationMs = 6000) => {
        if (cursorChatTimerRef.current) {
            clearTimeout(cursorChatTimerRef.current);
        }
        cursorChatTimerRef.current = setTimeout(() => {
            setCursorChat((prev) => {
                if (!prev) return null;
                if (prev.isEditing) {
                    // Start the fade-out animation instead of instantly removing it
                    return { ...prev, isEditing: false };
                }
                // If it was already fading out, now we remove it
                return null;
            });
        }, durationMs);
    }, []);

    // ─── Hooks ───────────────────────────────────────────
    useCanvasExport(stageRef);
    useKeyboardShortcuts();

    // ─── Effects ─────────────────────────────────────────
    useEffect(() => {
        const handleResize = () => setDimensions({ width: window.innerWidth, height: window.innerHeight });
        window.addEventListener('resize', handleResize);
        
        // Register thumbnail generator for auto-save
        useCanvasStore.getState().setGetThumbnailFn(() => {
            if (!stageRef.current) return null;
            return renderThumbnail(stageRef.current);
        });
        
        return () => {
            window.removeEventListener('resize', handleResize);
            useCanvasStore.getState().setGetThumbnailFn(() => null);
        };
    }, []);

    useEffect(() => {
        if (!laserPoints.length) return;
        const timer = setTimeout(() => setLaserPoints((prev) => prev.slice(2)), LASER_FADE_INTERVAL_MS);
        return () => clearTimeout(timer);
    }, [laserPoints]);

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === '/' && !e.ctrlKey && !e.metaKey) {
                const active = document.activeElement;
                if (
                    active &&
                    (active.tagName === 'INPUT' ||
                        active.tagName === 'TEXTAREA' ||
                        active.getAttribute('contenteditable') === 'true')
                ) {
                    return;
                }

                e.preventDefault();

                const stage = stageRef.current;
                const pos = stage?.getPointerPosition() || { x: window.innerWidth / 2, y: window.innerHeight / 2 };

                setCursorChat({
                    x: pos.x,
                    y: pos.y,
                    text: '',
                    isOpen: true,
                    isEditing: true,
                });
            }
            
            // Everything saves by itself; Ctrl+S just does it now.
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
                e.preventDefault();
                const store = useCanvasStore.getState();
                if (store.boardId && !store.isReadOnly) void store.saveToCloud(store.boardId);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    useEffect(() => {
        if (!cursorChat || !cursorChat.isOpen) return;

        const handleMouseMove = (e: MouseEvent) => {
            setCursorChat((prev) => {
                if (!prev) return null;
                // Only update position coordinates, keeping other state attributes intact
                return { ...prev, x: e.clientX, y: e.clientY };
            });
        };

        window.addEventListener('mousemove', handleMouseMove);
        return () => window.removeEventListener('mousemove', handleMouseMove);
    }, [cursorChat?.isOpen]);

    useEffect(() => {
        if (cursorChat && cursorChat.isOpen) {
            resetCursorChatTimer(6000);
        } else {
            if (cursorChatTimerRef.current) {
                clearTimeout(cursorChatTimerRef.current);
                cursorChatTimerRef.current = null;
            }
        }
    }, [cursorChat?.isOpen, cursorChat?.isEditing, resetCursorChatTimer]);

    useEffect(() => {
        if (cursorChat?.isEditing) {
            const timer = setTimeout(() => {
                cursorChatInputRef.current?.focus();
            }, 50);
            return () => clearTimeout(timer);
        }
    }, [cursorChat?.isEditing]);

    useEffect(() => {
        const handleInsertFile = async (event: Event) => {
            const customEvent = event as CustomEvent<File>;
            const file = customEvent.detail;
            if (!file) return;

            const { camera, zoom } = useCanvasStore.getState();
            const centerX = (-camera.x + window.innerWidth / 2) / zoom;
            const centerY = (-camera.y + window.innerHeight / 2) / zoom;
            await processUploadedFile(file, centerX, centerY);
        };
        window.addEventListener('insert-file', handleInsertFile as EventListener);
        return () => window.removeEventListener('insert-file', handleInsertFile as EventListener);
    }, [processUploadedFile]);

    useEffect(() => {
        if (!boardId) return;
        const stage = stageRef.current;
        if (!stage) return;
        const pos = stage.getRelativePointerPosition() || { x: 0, y: 0 };
        updateMyPresence(pos.x, pos.y, cursorChat?.isOpen ? cursorChat.text : '');
    }, [cursorChat?.text, cursorChat?.isOpen, boardId, updateMyPresence]);

    useEffect(() => {
        const handleEditLayerText = (e: Event) => {
            const ce = e as CustomEvent;
            setEditingText({ id: ce.detail.id, x: ce.detail.x, y: ce.detail.y, text: '' });
        };
        window.addEventListener('edit-layer-text', handleEditLayerText);
        return () => window.removeEventListener('edit-layer-text', handleEditLayerText);
    }, []);

    useEffect(() => {
        const handleAiCleanSketch = async () => {
            const store = useCanvasStore.getState();
            const selectedIds = store.selectedLayerIds;
            if (selectedIds.length === 0) return;
            
            const sketchLayers = store.layers.filter(l => selectedIds.includes(l.id) && (l.type === 'pen' || l.type === 'pencil'));
            if (sketchLayers.length === 0) {
                toast.error("Select pen/pencil sketches first.");
                return;
            }

            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            sketchLayers.forEach(l => {
                if (l.x < minX) minX = l.x;
                if (l.y < minY) minY = l.y;
                if (l.x + (l.width || 0) > maxX) maxX = l.x + (l.width || 0);
                if (l.y + (l.height || 0) > maxY) maxY = l.y + (l.height || 0);
            });
            
            const padding = 20;
            minX -= padding;
            minY -= padding;
            maxX += padding;
            maxY += padding;
            
            const stage = stageRef.current;
            if (!stage) return;
            
            toast.loading("AI is analyzing sketch...", { id: 'ai-clean' });
            
            const rect = {
                x: (minX * zoom) + camera.x,
                y: (minY * zoom) + camera.y,
                width: (maxX - minX) * zoom,
                height: (maxY - minY) * zoom,
                pixelRatio: 1
            };
            
            const dataUrl = stage.toDataURL(rect);
            
            try {
                const res = await fetch('/api/ai/clean-sketch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ imageBase64: dataUrl })
                });
                
                const data = await res.json();
                if (res.ok && data.layers) {
                    const newLayers = data.layers.map((l: any) => ({
                        ...l,
                        id: uuidv4(),
                        x: minX + l.x,
                        y: minY + l.y,
                    }));
                    
                    sketchLayers.forEach(l => store.removeLayer(l.id));
                    store.addLayers(newLayers);
                    store.setSelectedLayerIds(newLayers.map((l: any) => l.id));
                    store.saveHistory();
                    toast.success("Sketch cleaned!", { id: 'ai-clean' });
                } else {
                    toast.error(data.error || "Failed to process", { id: 'ai-clean' });
                }
            } catch (err) {
                console.error(err);
                toast.error("Error processing sketch", { id: 'ai-clean' });
            }
        };
        window.addEventListener('ai-clean-sketch', handleAiCleanSketch);

        const handleAiExplainer = () => {
            if (!stageRef.current) return;
            const store = useCanvasStore.getState();
            const targetIds = store.selectedLayerIds.length > 0 ? store.selectedLayerIds : store.layers.map(l => l.id);
            
            if (targetIds.length === 0) {
                toast.error("Canvas is empty");
                return;
            }

            const targetLayers = store.layers.filter(l => targetIds.includes(l.id));
            
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            targetLayers.forEach(l => {
                if (l.x < minX) minX = l.x;
                if (l.y < minY) minY = l.y;
                if (l.x + (l.width || 100) > maxX) maxX = l.x + (l.width || 100);
                if (l.y + (l.height || 100) > maxY) maxY = l.y + (l.height || 100);
            });

            // Add padding
            minX -= 20; minY -= 20; maxX += 20; maxY += 20;

            const oldScaleX = stageRef.current.scaleX();
            const oldScaleY = stageRef.current.scaleY();
            const oldX = stageRef.current.x();
            const oldY = stageRef.current.y();

            stageRef.current.scale({ x: 1, y: 1 });
            stageRef.current.position({ x: -minX, y: -minY });
            transformerRef.current?.hide();

            const dataUrl = stageRef.current.toDataURL({
                x: 0, y: 0,
                width: maxX - minX, height: maxY - minY,
                pixelRatio: 2,
            });

            stageRef.current.scale({ x: oldScaleX, y: oldScaleY });
            stageRef.current.position({ x: oldX, y: oldY });
            transformerRef.current?.show();

            window.dispatchEvent(new CustomEvent('open-ai-explainer', { detail: { imageBase64: dataUrl } }));
        };

        window.addEventListener('trigger-ai-explainer', handleAiExplainer);
        
        return () => {
            window.removeEventListener('ai-clean-sketch', handleAiCleanSketch);
            window.removeEventListener('trigger-ai-explainer', handleAiExplainer);
        };
    }, [camera, zoom]);

    useEffect(() => {
        if ((activeTool === 'select' || activeTool === 'lasso') && selectedLayerIds.length > 0 && transformerRef.current && stageRef.current) {
            const nodes = selectedLayerIds.map((id) => stageRef.current?.findOne(`#${id}`)).filter(Boolean) as Konva.Node[];
            if (nodes.length > 0) {
                transformerRef.current.nodes(nodes);
                transformerRef.current.getLayer()?.batchDraw();
            }
        }
    }, [selectedLayerIds, layers, activeTool]);

    // ─── Wheel Handler ───────────────────────────────────
    const handleWheel = useCallback((e: Konva.KonvaEventObject<WheelEvent>) => {
        e.evt.preventDefault();
        const stage = e.target.getStage();
        if (!stage) return;
        setContextMenuPos(null);

        if (e.evt.ctrlKey || e.evt.metaKey) {
            const scaleBy = 1.1;
            const oldScale = stage.scaleX();
            const pointer = stage.getPointerPosition();
            if (!pointer) return;
            const mousePointTo = { x: (pointer.x - stage.x()) / oldScale, y: (pointer.y - stage.y()) / oldScale };
            const newScale = e.evt.deltaY > 0 ? oldScale / scaleBy : oldScale * scaleBy;
            const clampedScale = Math.max(ZOOM_MIN, Math.min(newScale, ZOOM_MAX));
            setZoom(clampedScale);
            setCamera({ x: pointer.x - mousePointTo.x * clampedScale, y: pointer.y - mousePointTo.y * clampedScale });
        } else {
            setCamera({ x: camera.x - e.evt.deltaX, y: camera.y - e.evt.deltaY });
        }
    }, [camera, setCamera, setZoom]);

    // ─── Touch Pinch-to-Zoom Handlers ───────────────────────
    const handleTouchStart = (e: Konva.KonvaEventObject<TouchEvent>) => {
        if (e.evt.touches.length === 2) {
            e.evt.preventDefault();
            // The first finger may have begun a stroke or box; this is a pinch, so drop it.
            if (currentShapeId.current) removeLayer(currentShapeId.current);
            currentShapeId.current = null;
            setIsDrawing(false);
            setSelectionBox(null);
            setLassoPoints([]);
            stageRef.current?.stopDrag();
            const touch1 = e.evt.touches[0];
            const touch2 = e.evt.touches[1];
            lastTouchDistance.current = Math.hypot(touch1.clientX - touch2.clientX, touch1.clientY - touch2.clientY);
            lastTouchCenter.current = {
                x: (touch1.clientX + touch2.clientX) / 2,
                y: (touch1.clientY + touch2.clientY) / 2
            };
        } else {
            handlePointerDown(e);
        }
    };

    const handleTouchMove = (e: Konva.KonvaEventObject<TouchEvent>) => {
        if (e.evt.touches.length === 2) {
            e.evt.preventDefault();
            const stage = stageRef.current;
            if (!stage || !lastTouchDistance.current || !lastTouchCenter.current) return;

            const touch1 = e.evt.touches[0];
            const touch2 = e.evt.touches[1];
            const dist = Math.hypot(touch1.clientX - touch2.clientX, touch1.clientY - touch2.clientY);
            const center = {
                x: (touch1.clientX + touch2.clientX) / 2,
                y: (touch1.clientY + touch2.clientY) / 2
            };

            const oldScale = stage.scaleX();
            const scaleBy = dist / lastTouchDistance.current;
            const newScale = oldScale * scaleBy;
            const clampedScale = Math.max(ZOOM_MIN, Math.min(newScale, ZOOM_MAX));

            // Pan based on the movement of the center point between touches
            const dx = center.x - lastTouchCenter.current.x;
            const dy = center.y - lastTouchCenter.current.y;

            // Zoom around the center point
            const mousePointTo = {
                x: (center.x - stage.x()) / oldScale,
                y: (center.y - stage.y()) / oldScale
            };

            setZoom(clampedScale);
            setCamera({
                x: center.x - mousePointTo.x * clampedScale + dx,
                y: center.y - mousePointTo.y * clampedScale + dy
            });

            lastTouchDistance.current = dist;
            lastTouchCenter.current = center;
        } else {
            handlePointerMove(e);
        }
    };

    const handleTouchEnd = (e: Konva.KonvaEventObject<TouchEvent>) => {
        if (e.evt.touches.length < 2) {
            lastTouchDistance.current = null;
            lastTouchCenter.current = null;
        }
        handlePointerUp();
    };

    // ─── Pointer Handlers ────────────────────────────────
    const handlePointerDown = useCallback((e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
        if (isReadOnly && activeTool !== 'hand' && activeTool !== 'select') return;
        setContextMenuPos(null);
        if (editingText) {
            (document.activeElement as HTMLElement)?.blur();
            return;
        }
        if (isLocked && activeTool !== 'hand') return;

        const stage = e.target.getStage();
        const pos = stage?.getRelativePointerPosition();
        if (!pos || !stage) return;

        if (activeTool === 'hand') return;
        if (activeTool === 'laser') { setIsDrawing(true); setLaserPoints([pos.x, pos.y]); return; }
        if (activeTool === 'embed') {
            setEmbedPrompt({ x: pos.x, y: pos.y });
            return;
        }
        if (activeTool === 'lasso') {
            if (e.target === stage || e.target.name() === 'background') { setSelectedLayerIds([]); setLassoPoints([pos.x, pos.y]); setIsDrawing(true); }
            return;
        }
        if (activeTool === 'select') {
            if (e.target === stage || e.target.name() === 'background') { setSelectedLayerId(null); setSelectionBox({ x: pos.x, y: pos.y, width: 0, height: 0 }); setIsDrawing(true); }
            return;
        }
        if (activeTool === 'object-eraser') return;
        if (activeTool === 'comment') return; // Handled by CommentOverlay

        const storeLayers = useCanvasStore.getState().layers;

        if (activeTool === 'frame') {
            setSelectedLayerId(null);
            setIsDrawing(true);
            const newId = uuidv4();
            currentShapeId.current = newId;
            addLayer({
                id: newId,
                type: 'frame',
                x: pos.x, y: pos.y, width: 0, height: 0, fill: 'rgba(148, 163, 184, 0.03)',
                text: `Frame ${storeLayers.filter(l => l.type === 'frame').length + 1}`,
                opacity: activeOpacity,
            });
            return;
        }

        if (activeTool === 'shape' && activeShape === 'arrow') {
            setSelectedLayerId(null);
            setIsDrawing(true);
            const newId = uuidv4();
            currentShapeId.current = newId;

            const allSnaps = storeLayers.flatMap((l) => getSnapPoints(l));
            let startX = pos.x;
            let startY = pos.y;
            let startBinding: any = undefined;

            let closestSnap = null;
            let minDistance = 20;
            for (const snap of allSnaps) {
                const dist = Math.hypot(snap.x - pos.x, snap.y - pos.y);
                if (dist < minDistance) {
                    minDistance = dist;
                    closestSnap = snap;
                }
            }

            if (closestSnap) {
                startX = closestSnap.x;
                startY = closestSnap.y;
                startBinding = { elementId: closestSnap.elementId, snapPoint: closestSnap.type };
            }

            addLayer({
                id: newId,
                type: 'arrow',
                x: startX, y: startY, width: 0, height: 0, fill: activeColor,
                opacity: activeOpacity,
                startBinding,
            });
            return;
        }

        if ((activeTool as string) === 'code') {
            setSelectedLayerId(null);
            const newId = uuidv4();
            addLayer({ id: newId, type: 'code', x: pos.x, y: pos.y, width: 450, height: 300, fill: '#0f172a', text: '', opacity: activeOpacity, codeLanguage: '' });
            setActiveTool('select');
            setSelectedLayerId(newId);
            saveHistory();
            return;
        }

        if (activeTool === 'text' || activeTool === 'sticky') {
            setSelectedLayerId(null);
            const newId = uuidv4();
            if (activeTool === 'sticky') {
                const finalColor = activeColor !== '#000000' ? activeColor : DEFAULT_STICKY_FILL;
                addLayer({ id: newId, type: 'sticky', x: pos.x, y: pos.y, width: STICKY_WIDTH, height: STICKY_HEIGHT, fill: finalColor, text: '', opacity: activeOpacity, fontFamily: useCanvasStore.getState().activeFontFamily });
            } else {
                addLayer({ id: newId, type: 'text', x: pos.x, y: pos.y, width: 200, height: 50, fill: activeColor, text: '', opacity: activeOpacity, fontFamily: useCanvasStore.getState().activeFontFamily });
            }
            const absPos = stage.getPointerPosition() || pos;
            setTimeout(() => setEditingText({ id: newId, x: absPos.x, y: absPos.y, text: '' }), 50);
            return;
        }

        setSelectedLayerId(null);
        setIsDrawing(true);
        const newId = uuidv4();
        currentShapeId.current = newId;
        addLayer({
            id: newId,
            type: activeTool === 'shape' ? activeShape : activeTool === 'eraser' ? 'eraser' : (activeTool as any),
            x: pos.x, y: pos.y, width: 0, height: 0,
            fill: (activeTool === 'pen' || activeTool === 'pencil') ? 'transparent' : activeTool === 'shape' && activeColor === '#000000' && FILLED_SHAPES.has(activeShape) ? DEFAULT_SHAPE_FILL : activeColor,
            stroke: activeTool === 'pen' || activeTool === 'pencil' ? activeColor : undefined,
            points: activeTool === 'pen' || activeTool === 'pencil' || activeTool === 'eraser' ? [0, 0] : undefined,
            eraserSize: activeTool === 'eraser' ? eraserSize : undefined,
            penSize: activeTool === 'pen' || activeTool === 'pencil' ? penSize : undefined,
            opacity: activeOpacity,
            dashPattern: useCanvasStore.getState().activeDashPattern,
        });
    }, [isReadOnly, editingText, isLocked, activeTool, activeShape, activeColor, activeOpacity, eraserSize, penSize, addLayer, updateLayer, saveHistory, setIsDrawing, setSelectedLayerId, setSelectedLayerIds]);

    const handlePointerMove = useCallback((e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
        if (isReadOnly && activeTool !== 'hand' && activeTool !== 'select') return;
        const stage = e.target.getStage();
        const pos = stage?.getRelativePointerPosition();
        if (pos) {
            updateMyPresence(pos.x, pos.y, cursorChat?.isOpen ? cursorChat.text : '');
        }

        if (!isDrawing) return;
        if (!pos) return;

        if (activeTool === 'laser') { setLaserPoints((prev) => [...prev, pos.x, pos.y]); return; }
        if (activeTool === 'lasso') { setLassoPoints((prev) => [...prev, pos.x, pos.y]); return; }
        if (activeTool === 'select' && selectionBox) { setSelectionBox({ ...selectionBox, width: pos.x - selectionBox.x, height: pos.y - selectionBox.y }); return; }

        if (!currentShapeId.current) return;
        const storeLayers = useCanvasStore.getState().layers;
        const currentShape = storeLayers.find((layer) => layer.id === currentShapeId.current);
        if (!currentShape) return;

        if (activeTool === 'pen' || activeTool === 'pencil' || activeTool === 'eraser') {
            updateLayer(currentShapeId.current, { points: [...(currentShape.points || []), pos.x - currentShape.x, pos.y - currentShape.y] });
        } else {
            if (currentShape.type === 'arrow') {
                const allSnaps = storeLayers.flatMap((l) => getSnapPoints(l)).filter(s => s.elementId !== currentShape.startBinding?.elementId);
                let endX = pos.x;
                let endY = pos.y;
                let hoverSnap = null;

                let minDistance = 20;
                for (const snap of allSnaps) {
                    const dist = Math.hypot(snap.x - pos.x, snap.y - pos.y);
                    if (dist < minDistance) {
                        minDistance = dist;
                        hoverSnap = snap;
                    }
                }

                if (hoverSnap) {
                    endX = hoverSnap.x;
                    endY = hoverSnap.y;
                    setActiveSnapPoint(hoverSnap);
                } else {
                    setActiveSnapPoint(null);
                }

                const allObstacles: BoundingBox[] = storeLayers
                    .filter(l => l.type !== 'arrow' && l.type !== 'straight-line' && l.type !== 'pen' && l.type !== 'pencil')
                    .map(l => ({ id: l.id, x: l.x, y: l.y, width: Math.abs(l.width || 0), height: Math.abs(l.height || 0) }));

                let absPoints: number[];
                if (currentShape.connectorStyle === 'curved') {
                    absPoints = getCurvedPath(
                        { x: currentShape.x, y: currentShape.y },
                        { x: endX, y: endY },
                        currentShape.startBinding?.snapPoint,
                        hoverSnap?.type as any
                    );
                } else if (currentShape.connectorStyle === 'straight') {
                    absPoints = getStraightPath({ x: currentShape.x, y: currentShape.y }, { x: endX, y: endY });
                } else {
                    absPoints = getOrthogonalPath(
                        { x: currentShape.x, y: currentShape.y },
                        { x: endX, y: endY },
                        currentShape.startBinding?.elementId,
                        hoverSnap?.elementId,
                        allObstacles
                    );
                }
                
                updateLayer(currentShapeId.current, {
                    width: endX - currentShape.x,
                    height: endY - currentShape.y,
                    points: absPoints.map((val, idx) => idx % 2 === 0 ? val - currentShape.x : val - currentShape.y),
                });
            } else {
                let w = pos.x - currentShape.x;
                let h = pos.y - currentShape.y;
                if (e.evt.shiftKey && (currentShape.type === 'rectangle' || currentShape.type === 'ellipse' || currentShape.type === 'triangle')) {
                    const size = Math.max(Math.abs(w), Math.abs(h));
                    w = Math.sign(w) * size;
                    h = Math.sign(h) * size;
                }
                updateLayer(currentShapeId.current, { width: w, height: h });
            }
        }
    }, [isReadOnly, isDrawing, activeTool, selectionBox, updateLayer, updateMyPresence, cursorChat?.isOpen, cursorChat?.text]);

    const handlePointerUp = useCallback(() => {
        if (!isDrawing) return;
        setIsDrawing(false);

        if (activeTool === 'laser') return;

        const storeLayers = useCanvasStore.getState().layers;

        if (activeTool === 'lasso' && lassoPoints.length > 4) {
            let capturedIds: string[] = [];
            storeLayers.forEach((layer) => {
                const cx = layer.x + (layer.width ? layer.width / 2 : 0);
                const cy = layer.y + (layer.height ? layer.height / 2 : 0);
                if (isPointInPolygon([cx, cy], lassoPoints)) capturedIds.push(layer.id);
            });
            
            // Escalate to group IDs and deduplicate
            capturedIds = Array.from(new Set(capturedIds.map(id => {
                const l = storeLayers.find(sl => sl.id === id);
                if (l?.parentId) {
                    const p = storeLayers.find(sl => sl.id === l.parentId);
                    if (p && p.type === 'group') return p.id;
                }
                return id;
            })));

            if (capturedIds.length > 0) setSelectedLayerIds(capturedIds);
            setLassoPoints([]);
            return;
        }

        if (activeTool === 'select' && selectionBox && stageRef.current) {
            const boxRect = {
                x: selectionBox.width < 0 ? selectionBox.x + selectionBox.width : selectionBox.x,
                y: selectionBox.height < 0 ? selectionBox.y + selectionBox.height : selectionBox.y,
                width: Math.abs(selectionBox.width), height: Math.abs(selectionBox.height),
            };
            let capturedIds: string[] = [];
            storeLayers.forEach((layer) => {
                let lX1, lY1, lX2, lY2;
                
                if ((layer.type === 'pen' || layer.type === 'pencil') && layer.points && layer.points.length > 0) {
                    const xs = layer.points.filter((_, i) => i % 2 === 0);
                    const ys = layer.points.filter((_, i) => i % 2 !== 0);
                    lX1 = Math.min(...xs) + layer.x;
                    lX2 = Math.max(...xs) + layer.x;
                    lY1 = Math.min(...ys) + layer.y;
                    lY2 = Math.max(...ys) + layer.y;
                } else {
                    if (layer.width === undefined || layer.height === undefined) return;
                    const layerX2 = layer.x + layer.width;
                    const layerY2 = layer.y + layer.height;
                    lX1 = Math.min(layer.x, layerX2);
                    lX2 = Math.max(layer.x, layerX2);
                    lY1 = Math.min(layer.y, layerY2);
                    lY2 = Math.max(layer.y, layerY2);
                }
                
                const bX1 = boxRect.x;
                const bX2 = boxRect.x + boxRect.width;
                const bY1 = boxRect.y;
                const bY2 = boxRect.y + boxRect.height;
                
                if (lX1 <= bX2 && lX2 >= bX1 && lY1 <= bY2 && lY2 >= bY1) {
                    capturedIds.push(layer.id);
                }
            });
            // Escalate to group IDs and deduplicate
            capturedIds = Array.from(new Set(capturedIds.map(id => {
                const l = storeLayers.find(sl => sl.id === id);
                if (l?.parentId) {
                    const p = storeLayers.find(sl => sl.id === l.parentId);
                    if (p && p.type === 'group') return p.id;
                }
                return id;
            })));
            
            if (capturedIds.length > 0) { setSelectedLayerIds(capturedIds); setSelectedLayerId(capturedIds[0]); }
            setSelectionBox(null);
            return;
        }

        if (currentShapeId.current) {
            const currentShape = storeLayers.find((layer) => layer.id === currentShapeId.current);
            if (currentShape) {
                if (currentShape.type === 'arrow' && activeSnapPoint) {
                    updateLayer(currentShapeId.current, {
                        endBinding: { elementId: activeSnapPoint.elementId, snapPoint: activeSnapPoint.type }
                    });
                } else if ((currentShape.type === 'pen' || currentShape.type === 'pencil' || currentShape.type === 'eraser') && currentShape.points && currentShape.points.length >= 4) {
                    const points = currentShape.points;
                    const xs = points.filter((_, idx) => idx % 2 === 0);
                    const ys = points.filter((_, idx) => idx % 2 !== 0);
                    const minX = Math.min(...xs);
                    const maxX = Math.max(...xs);
                    const minY = Math.min(...ys);
                    const maxY = Math.max(...ys);
                    
                    const newX = currentShape.x + minX;
                    const newY = currentShape.y + minY;
                    const newWidth = maxX - minX;
                    const newHeight = maxY - minY;
                    const newPoints = points.map((val, idx) => idx % 2 === 0 ? val - minX : val - minY);
                    
                    updateLayer(currentShapeId.current, {
                        x: newX,
                        y: newY,
                        width: newWidth,
                        height: newHeight,
                        points: newPoints
                    });
                }
            }
            if (currentShape && activeTool !== 'pen' && activeTool !== 'pencil' && activeTool !== 'eraser') {
                const isLine = currentShape.type === 'arrow' || currentShape.type === 'straight-line';
                if (Math.abs(currentShape.width) < 5 && Math.abs(currentShape.height) < 5) {
                    if (isLine) {
                        // A click without a drag is not a line.
                        removeLayer(currentShape.id);
                        currentShapeId.current = null;
                        setActiveSnapPoint(null);
                        return;
                    }
                    const size = currentShape.type === 'frame' ? { width: 800, height: 450 } : { width: 140, height: 100 };
                    updateLayer(currentShape.id, { ...size, x: currentShape.x - size.width / 2, y: currentShape.y - size.height / 2 });
                } else if (!isLine && (currentShape.width < 0 || currentShape.height < 0)) {
                    // Dragged up or left: store a normal box, which everything else expects.
                    updateLayer(currentShape.id, {
                        x: Math.min(currentShape.x, currentShape.x + currentShape.width),
                        y: Math.min(currentShape.y, currentShape.y + currentShape.height),
                        width: Math.abs(currentShape.width),
                        height: Math.abs(currentShape.height),
                    });
                }
                setActiveTool('select');
                setSelectedLayerId(currentShape.id);
            }
            currentShapeId.current = null;
            setActiveSnapPoint(null);
            saveHistory();
        }
    }, [isDrawing, activeTool, activeSnapPoint, lassoPoints, selectionBox, setIsDrawing, setSelectedLayerIds, setSelectedLayerId, saveHistory, setActiveTool, updateLayer, removeLayer]);

    // ─── Layer Callbacks ─────────────────────────────────
    const recalculateConnectedArrows = useCallback((draggedId: string, nextX: number, nextY: number) => {
        const storeLayers = useCanvasStore.getState().layers;
        const connectedArrows = storeLayers.filter(
            (layer) =>
                layer.type === 'arrow' &&
                (layer.startBinding?.elementId === draggedId || layer.endBinding?.elementId === draggedId)
        );

        connectedArrows.forEach((arrow) => {
            let startX = arrow.x;
            let startY = arrow.y;
            if (arrow.startBinding) {
                const startBinding = arrow.startBinding;
                const shape = startBinding.elementId === draggedId
                    ? { ...storeLayers.find((l) => l.id === draggedId)!, x: nextX, y: nextY }
                    : storeLayers.find((l) => l.id === startBinding.elementId);
                if (shape) {
                    const pt = getSnapPointCoords(shape, startBinding.snapPoint);
                    startX = pt.x;
                    startY = pt.y;
                }
            }

            let endX = arrow.x + arrow.width;
            let endY = arrow.y + arrow.height;
            if (arrow.endBinding) {
                const endBinding = arrow.endBinding;
                const shape = endBinding.elementId === draggedId
                    ? { ...storeLayers.find((l) => l.id === draggedId)!, x: nextX, y: nextY }
                    : storeLayers.find((l) => l.id === endBinding.elementId);
                if (shape) {
                    const pt = getSnapPointCoords(shape, endBinding.snapPoint);
                    endX = pt.x;
                    endY = pt.y;
                }
            }

            const allObstacles: BoundingBox[] = storeLayers
                .filter(l => l.type !== 'arrow' && l.type !== 'straight-line' && l.type !== 'pen')
                .map(l => ({
                    id: l.id,
                    x: l.id === draggedId ? nextX : l.x,
                    y: l.id === draggedId ? nextY : l.y,
                    width: Math.abs(l.width || 0),
                    height: Math.abs(l.height || 0),
                }));

            let absPoints: number[];
            if (arrow.connectorStyle === 'curved') {
                absPoints = getCurvedPath(
                    { x: startX, y: startY },
                    { x: endX, y: endY },
                    arrow.startBinding?.snapPoint,
                    arrow.endBinding?.snapPoint
                );
            } else if (arrow.connectorStyle === 'straight') {
                absPoints = getStraightPath({ x: startX, y: startY }, { x: endX, y: endY });
            } else {
                absPoints = getOrthogonalPath(
                    { x: startX, y: startY },
                    { x: endX, y: endY },
                    arrow.startBinding?.elementId,
                    arrow.endBinding?.elementId,
                    allObstacles
                );
            }

            updateLayer(arrow.id, {
                x: startX,
                y: startY,
                width: endX - startX,
                height: endY - startY,
                points: absPoints.map((val, idx) => idx % 2 === 0 ? val - startX : val - startY),
            });
        });
    }, [updateLayer]);

    const handleLayerDragMove = useCallback((id: string, x: number, y: number) => {
        const store = useCanvasStore.getState();
        const storeLayers = store.layers;
        const layer = storeLayers.find((l) => l.id === id);
        if (!layer) return;

        const selectedIds = store.selectedLayerIds;
        if (selectedIds.includes(id) && selectedIds.length > 1) {
            const dx = x - layer.x;
            const dy = y - layer.y;
            selectedIds.forEach(selectedId => {
                const sLayer = storeLayers.find(l => l.id === selectedId);
                if (sLayer) {
                    const nx = sLayer.x + dx;
                    const ny = sLayer.y + dy;
                    updateLayer(selectedId, { x: nx, y: ny });
                    if (sLayer.type === 'group' || sLayer.type === 'frame') {
                        storeLayers
                            .filter((child) => (child.parentId === selectedId || child.frameId === selectedId) && !selectedIds.includes(child.id))
                            .forEach((child) => updateLayer(child.id, { x: child.x + dx, y: child.y + dy }));
                    }
                    recalculateConnectedArrows(selectedId, nx, ny);
                }
            });
            return;
        }

        const frame = layer;
        if (frame && (frame.type === 'frame' || frame.type === 'group')) {
            const dx = x - frame.x;
            const dy = y - frame.y;
            updateLayer(id, { x, y });

            const children = storeLayers.filter((l) => l.parentId === id || l.frameId === id);
            children.forEach((child) => {
                const nextChildX = child.x + dx;
                const nextChildY = child.y + dy;
                updateLayer(child.id, { x: nextChildX, y: nextChildY });
                
                recalculateConnectedArrows(child.id, nextChildX, nextChildY);
            });
        } else {
            updateLayer(id, { x, y });
            recalculateConnectedArrows(id, x, y);
        }
    }, [updateLayer, recalculateConnectedArrows]);

    const checkShapeFrameContainment = useCallback((shapeId: string, sx: number, sy: number) => {
        const storeLayers = useCanvasStore.getState().layers;
        const shape = storeLayers.find((l) => l.id === shapeId);
        if (!shape || shape.type === 'frame') return;

        const sw = shape.width || 0;
        const sh = shape.height || 0;
        const cx = sx + sw / 2;
        const cy = sy + sh / 2;

        const frames = storeLayers.filter((l) => l.type === 'frame');
        let containingFrameId: string | undefined = undefined;

        for (const frame of frames) {
            const fx1 = frame.width < 0 ? frame.x + frame.width : frame.x;
            const fx2 = frame.width < 0 ? frame.x : frame.x + frame.width;
            const fy1 = frame.height < 0 ? frame.y + frame.height : frame.y;
            const fy2 = frame.height < 0 ? frame.y : frame.y + frame.height;

            if (cx >= fx1 && cx <= fx2 && cy >= fy1 && cy <= fy2) {
                containingFrameId = frame.id;
                break;
            }
        }

        if (shape.frameId !== containingFrameId) {
            updateLayer(shapeId, { frameId: containingFrameId });
        }
    }, [updateLayer]);

    const updateAllFramesContainment = useCallback(() => {
        const storeLayers = useCanvasStore.getState().layers;
        const shapes = storeLayers.filter((l) => l.type !== 'frame' && l.type !== 'arrow');
        const frames = storeLayers.filter((l) => l.type === 'frame');

        shapes.forEach((shape) => {
            const sw = shape.width || 0;
            const sh = shape.height || 0;
            const cx = shape.x + sw / 2;
            const cy = shape.y + sh / 2;

            let containingFrameId: string | undefined = undefined;
            for (const frame of frames) {
                const fx1 = frame.width < 0 ? frame.x + frame.width : frame.x;
                const fx2 = frame.width < 0 ? frame.x : frame.x + frame.width;
                const fy1 = frame.height < 0 ? frame.y + frame.height : frame.y;
                const fy2 = frame.height < 0 ? frame.y : frame.y + frame.height;

                if (cx >= fx1 && cx <= fx2 && cy >= fy1 && cy <= fy2) {
                    containingFrameId = frame.id;
                    break;
                }
            }

            if (shape.frameId !== containingFrameId) {
                updateLayer(shape.id, { frameId: containingFrameId });
            }
        });
    }, [updateLayer]);

    const handleLayerDragEnd = useCallback((id: string, x: number, y: number) => {
        const store = useCanvasStore.getState();
        const storeLayers = store.layers;
        const layer = storeLayers.find((l) => l.id === id);
        if (!layer) return;

        const selectedIds = store.selectedLayerIds;
        if (selectedIds.includes(id) && selectedIds.length > 1) {
            const dx = x - layer.x;
            const dy = y - layer.y;
            selectedIds.forEach(selectedId => {
                const sLayer = storeLayers.find(l => l.id === selectedId);
                if (sLayer) {
                    const nx = sLayer.x + dx;
                    const ny = sLayer.y + dy;
                    updateLayer(selectedId, { x: nx, y: ny });
                    
                    recalculateConnectedArrows(selectedId, nx, ny);
                    if (sLayer.type !== 'frame' && sLayer.type !== 'group') {
                        checkShapeFrameContainment(selectedId, nx, ny);
                    }
                }
            });
            saveHistory();
            return;
        }

        const frame = layer;
        if (frame?.type === 'group' || frame?.type === 'frame') {
            const dx = x - frame.x;
            const dy = y - frame.y;
            updateLayer(id, { x, y });

            const children = storeLayers.filter((l) => l.parentId === id || l.frameId === id);
            children.forEach((child) => {
                const nextChildX = child.x + dx;
                const nextChildY = child.y + dy;
                updateLayer(child.id, { x: nextChildX, y: nextChildY });
                recalculateConnectedArrows(child.id, nextChildX, nextChildY);
            });
            if (frame.type === 'frame') {
                updateAllFramesContainment();
            }
        } else {
            updateLayer(id, { x, y });
            recalculateConnectedArrows(id, x, y);
            checkShapeFrameContainment(id, x, y);
        }
        saveHistory();
    }, [updateLayer, recalculateConnectedArrows, checkShapeFrameContainment, updateAllFramesContainment, saveHistory]);

    const handleGroupTransform = useCallback((id: string, x: number, y: number, width: number, height: number, storeLayers: any[]) => {
        const layer = storeLayers.find(l => l.id === id);
        if (!layer) return;

        const oldX = layer.x;
        const oldY = layer.y;
        const oldW = Math.max(0.001, layer.width || 1);
        const oldH = Math.max(0.001, layer.height || 1);
        
        const scaleX = width / oldW;
        const scaleY = height / oldH;
        
        updateLayer(id, { x, y, width, height });
        
        const children = storeLayers.filter(l => l.parentId === id);
        children.forEach(child => {
            const cx = x + (child.x - oldX) * scaleX;
            const cy = y + (child.y - oldY) * scaleY;
            
            let updates: any = { x: cx, y: cy };
            
            if (child.points) {
                updates.points = child.points.map((p: number, i: number) => 
                    i % 2 === 0 ? p * scaleX : p * scaleY
                );
            }
            
            if (child.width !== undefined) updates.width = child.width * scaleX;
            if (child.height !== undefined) updates.height = child.height * scaleY;
            if (child.fontSize !== undefined) updates.fontSize = child.fontSize * scaleY;
            if (child.penSize !== undefined) updates.penSize = child.penSize * ((scaleX + scaleY) / 2);
            
            updateLayer(child.id, updates);
            recalculateConnectedArrows(child.id, cx, cy);
        });
    }, [updateLayer, recalculateConnectedArrows]);

    const handleLayerTransform = useCallback((id: string, x: number, y: number, width: number, height: number) => {
        const storeLayers = useCanvasStore.getState().layers;
        const layer = storeLayers.find(l => l.id === id);
        if (layer?.type === 'group') {
            handleGroupTransform(id, x, y, width, height, storeLayers);
        } else {
            updateLayer(id, { x, y, width, height });
            recalculateConnectedArrows(id, x, y);
        }
    }, [updateLayer, recalculateConnectedArrows, handleGroupTransform]);

    const handleLayerTransformEnd = useCallback((id: string, x: number, y: number, width: number, height: number) => {
        const storeLayers = useCanvasStore.getState().layers;
        const layer = storeLayers.find(l => l.id === id);
        if (layer?.type === 'group') {
            handleGroupTransform(id, x, y, width, height, storeLayers);
        } else {
            updateLayer(id, { x, y, width, height });
            recalculateConnectedArrows(id, x, y);
            if (layer?.type === 'frame') {
                updateAllFramesContainment();
            } else {
                checkShapeFrameContainment(id, x, y);
            }
        }
        saveHistory();
    }, [updateLayer, recalculateConnectedArrows, checkShapeFrameContainment, updateAllFramesContainment, saveHistory, handleGroupTransform]);

    const handleLayerClick = useCallback((id: string) => {
        const storeLayers = useCanvasStore.getState().layers;
        let targetId = id;
        const layer = storeLayers.find(l => l.id === id);
        
        if (layer?.parentId) {
            const parent = storeLayers.find(l => l.id === layer.parentId);
            if (parent && parent.type === 'group') {
                targetId = parent.id;
            }
        }

        if (!isLocked && activeTool === 'select') {
            const { selectedLayerIds: current } = useCanvasStore.getState();
            const event = window.event as MouseEvent | undefined;
            // Shift adds to or removes from the selection.
            if (event?.shiftKey) setSelectedLayerIds(current.includes(targetId) ? current.filter((item) => item !== targetId) : [...current, targetId]);
            else setSelectedLayerId(targetId);
        }
        if (!isLocked && activeTool === 'object-eraser') useCanvasStore.getState().deleteLayers([targetId]);
    }, [isLocked, activeTool, setSelectedLayerId]);

    const handleLayerDblClick = useCallback((layer: Layer, e: Konva.KonvaEventObject<MouseEvent>) => {
        if (isReadOnly || isLocked || layer.isLocked || activeTool !== 'select') return;
        const editable = ['text', 'sticky', 'rectangle', 'ellipse', 'diamond', 'hexagon', 'triangle', 'arrow', 'straight-line'];
        if (editable.includes(layer.type)) {
            const { x, y } = e.target.absolutePosition();
            setEditingText({ id: layer.id, x, y, text: layer.text || '' });
        }
    }, [isReadOnly, isLocked, activeTool]);

    const handleTextDblClick = useCallback((id: string, x: number, y: number, text: string) => {
        setEditingText({ id, x, y, text });
    }, []);

    const handlePdfPageChange = useCallback((id: string, pageIndex: number) => {
        updateLayer(id, { pdfPageIndex: pageIndex });
        saveHistory();
    }, [updateLayer, saveHistory]);

    const handleMouseEnter = useCallback((id: string) => {
        if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
        setHoveredShapeId(id);
    }, []);

    const handleMouseLeave = useCallback((id: string) => {
        if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
        hoverTimeoutRef.current = setTimeout(() => {
            setHoveredShapeId((prev) => (prev === id ? null : prev));
        }, 800);
    }, []);

    // Open with everything in view. This component mounts once the board has loaded.
    useEffect(() => {
        const store = useCanvasStore.getState();
        if (!store.layers.length) return;
        const view = fitView(store.layers, { width: window.innerWidth, height: window.innerHeight }, Math.min(100, window.innerWidth * 0.08));
        store.setZoom(view.zoom);
        store.setCamera(view.camera);
    }, []);

    const finishEditing = () => {
        if (!editingText) return;
        const { id, text } = editingText;
        setEditingText(null);
        if (!text.trim() && layers.find((layer) => layer.id === id)?.type === 'text') removeLayer(id);
        else updateLayer(id, { text });
        if (activeTool === 'text' || activeTool === 'sticky') setActiveTool('select');
        saveHistory();
    };

    // ─── Render ──────────────────────────────────────────
    const editingLayer = editingText ? layers.find((l) => l.id === editingText.id) : null;
    const isSticky = editingLayer?.type === 'sticky';
    const isComment = editingLayer?.type === 'comment';
    const isFrame = editingLayer?.type === 'frame';

    const getStickyFontSize = (textStr: string = '', w: number, h: number) => {
        const textLength = textStr.length || 1;
        const textPadding = 24;
        const area = Math.max(100, (w - textPadding) * (h - textPadding));
        const calculated = Math.sqrt(area / textLength / 0.7);
        return Math.min(24, Math.max(12, Math.floor(calculated)));
    };

    const textareaStyle = (() => {
        if (!editingText || !editingLayer) return {};
        const bg = isSticky || isComment ? (editingLayer.fill || '#fef08a') : 'rgba(255,255,255,0.9)';
        const textCol = '#0f172a';
        const fontFamily = editingLayer.fontFamily || 'sans-serif';
        
        if (isFrame) {
            return {
                top: editingText.y,
                left: editingText.x,
                width: '140px',
                height: '26px',
                backgroundColor: '#000000',
                color: '#94a3b8',
                fontSize: `${14 * zoom}px`,
                padding: '2px 6px',
                border: '1px solid #475569',
                borderRadius: '4px',
                lineHeight: '1.2',
                fontFamily,
                fontWeight: 'bold',
            };
        }

        if (isSticky) {
            const fs = getStickyFontSize(editingText.text, editingLayer.width, editingLayer.height);
            const pad = 20 * zoom;
            return {
                top: editingText.y,
                left: editingText.x,
                width: `${editingLayer.width * zoom}px`,
                height: `${editingLayer.height * zoom}px`,
                backgroundColor: bg,
                color: textCol,
                fontSize: `${fs * zoom}px`,
                padding: `${pad}px`,
                textAlign: 'center' as const,
                border: 'none',
                boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
                borderRadius: '4px',
                lineHeight: '1.4',
                fontFamily,
                fontWeight: editingLayer.fontWeight || 'normal',
                fontStyle: editingLayer.fontStyle || 'normal',
                textDecoration: editingLayer.textDecoration || 'none'
            };
        }

        if (isComment) {
            return {
                top: editingText.y,
                left: editingText.x,
                width: `${COMMENT_WIDTH * zoom}px`,
                height: `${COMMENT_HEIGHT * zoom}px`,
                backgroundColor: bg,
                color: textCol,
                fontSize: `${16 * zoom}px`,
                padding: `${10 * zoom}px`,
                border: '1px solid #eab308',
                borderRadius: '4px',
                fontFamily,
            };
        }

        return {
            top: editingText.y,
            left: editingText.x,
            minWidth: '200px',
            backgroundColor: 'rgba(255,255,255,0.9)',
            border: '2px solid #6366f1',
            color: editingLayer.fill || '#000000',
            fontSize: `${20 * zoom}px`,
            padding: '8px',
            fontFamily,
            textAlign: editingLayer.textAlign || 'left',
            fontWeight: editingLayer.fontWeight || 'normal',
            fontStyle: editingLayer.fontStyle || 'normal',
            textDecoration: editingLayer.textDecoration || 'none'
        };
    })();

    // ─── Mind Mapping Auto-Layout ───────────────────────────────────────────
    const handleAddNode = (direction: 'top' | 'right' | 'bottom' | 'left', parentLayer: Layer) => {
        if (isReadOnly) return;
        const spacingX = 120;
        const spacingY = 120;
        
        let newX = parentLayer.x;
        let newY = parentLayer.y;
        
        if (direction === 'top') newY -= parentLayer.height + spacingY;
        if (direction === 'bottom') newY += parentLayer.height + spacingY;
        if (direction === 'left') newX -= parentLayer.width + spacingX;
        if (direction === 'right') newX += parentLayer.width + spacingX;

        // Simple Collision Detection / Fan-out shift
        const allLayers = useCanvasStore.getState().layers;
        let collision = true;
        let shiftMultiplier = 1;
        while (collision && shiftMultiplier < 10) {
            collision = allLayers.some(l => 
                l.id !== parentLayer.id && 
                Math.abs(l.x - newX) < parentLayer.width && 
                Math.abs(l.y - newY) < parentLayer.height
            );
            
            if (collision) {
                // Shift perpendicularly to the direction of generation
                if (direction === 'left' || direction === 'right') {
                    newY += (parentLayer.height + 20) * (shiftMultiplier % 2 === 0 ? -shiftMultiplier : Math.ceil(shiftMultiplier / 2));
                } else {
                    newX += (parentLayer.width + 20) * (shiftMultiplier % 2 === 0 ? -shiftMultiplier : Math.ceil(shiftMultiplier / 2));
                }
                shiftMultiplier++;
            }
        }

        const newId = uuidv4();
        const childNode: Layer = {
            ...parentLayer,
            id: newId,
            x: newX,
            y: newY,
            text: '', // clear text for new node
        };

        const arrowId = uuidv4();
        const arrowNode: Layer = {
            id: arrowId,
            type: 'arrow',
            x: 0, y: 0, width: 0, height: 0,
            fill: parentLayer.stroke || parentLayer.fill,
            stroke: parentLayer.stroke || parentLayer.fill,
            startBinding: { elementId: parentLayer.id, snapPoint: direction },
            endBinding: { elementId: newId, snapPoint: direction === 'left' ? 'right' : direction === 'right' ? 'left' : direction === 'top' ? 'bottom' : 'top' },
        };

        addLayers([childNode, arrowNode]);
        recalculateConnectedArrows(newId, newX, newY);
        setSelectedLayerId(newId);
        setActiveTool('select');
        saveHistory();
        
        // Auto-focus text editor for the new shape
        setTimeout(() => {
            setEditingText({
                id: newId,
                x: camera.x + newX * zoom,
                y: camera.y + newY * zoom,
                text: ''
            });
        }, 50);
    };

    const selectedLayer = selectedLayerIds.length === 1 ? layers.find(l => l.id === selectedLayerIds[0]) : null;
    const isMindMapCompatible = selectedLayer && ['rectangle', 'ellipse', 'diamond', 'hexagon', 'triangle', 'sticky', 'text'].includes(selectedLayer.type);

    return (
        <div
            className={`relative w-full h-full ${activeTool === 'hand' ? (isDrawing ? 'cursor-grabbing' : 'cursor-grab') : ''}`}
            style={getBackgroundStyle(backgroundColor, bgPattern, zoom, camera)}
            onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                e.dataTransfer.dropEffect = 'copy';
                setIsDraggingFile(true);
            }}
            onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingFile(false);
            }}
            onDrop={async (e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingFile(false);

                const files = e.dataTransfer.files;
                if (!files || files.length === 0) return;

                const file = files[0];
                const rect = stageRef.current?.container().getBoundingClientRect();
                if (!rect) return;

                const clientX = e.clientX - rect.left;
                const clientY = e.clientY - rect.top;
                const dropX = (clientX - camera.x) / zoom;
                const dropY = (clientY - camera.y) / zoom;

                await processUploadedFile(file, dropX, dropY);
            }}
        >
            {/* Absolute positioning layer for HTML Overlays */}
            <div className="absolute inset-0 pointer-events-none z-[100]">
                <CodeBlockOverlay />
                <IframeEmbedOverlay />
                {layers.filter(l => l.link).map(layer => {
                    const screenX = layer.x * zoom + camera.x;
                    const screenY = layer.y * zoom + camera.y;
                    const screenW = (layer.width || 0) * zoom;
                    return (
                        <div 
                            key={`link-${layer.id}`}
                            className="absolute pointer-events-auto cursor-pointer p-1 bg-white dark:bg-slate-800 rounded-full shadow hover:scale-110 transition-transform"
                            style={{ 
                                left: screenX + screenW - 12, 
                                top: screenY - 12,
                                border: '1px solid #e2e8f0'
                            }}
                            title={`Open Link: ${layer.link}`}
                            onClick={(e) => {
                                e.stopPropagation();
                                const url = safeUrl(layer.link);
                                if (url) window.open(url, '_blank', 'noopener,noreferrer');
                            }}
                        >
                            <ExternalLink className="w-3 h-3 text-blue-500" />
                        </div>
                    );
                })}
            </div>

            <CanvasSearch />

            {editingText && (
                <textarea
                    className="absolute z-50 shadow-xl rounded outline-none resize-none pointer-events-auto"
                    style={{ ...textareaStyle, fontFamily: ((editingLayer?.isSketch ?? isSketchMode) && editingLayer?.type !== 'frame') ? "'Comic Sans MS', 'Chalkboard SE', 'Marker Felt', cursive" : "sans-serif" }}
                    value={editingText.text}
                    autoFocus
                    onChange={(e) => setEditingText({ ...editingText, text: e.target.value })}
                    onBlur={finishEditing}
                    onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); e.currentTarget.blur(); } }}
                />
            )}

            {/* Mind-Map Quick Add Overlay */}
            {selectedLayer && isMindMapCompatible && activeTool === 'select' && !isDraggingFile && !isDrawing && !isReadOnly && (
                <div 
                    className="absolute z-50 pointer-events-none"
                    style={{
                        left: camera.x + selectedLayer.x * zoom,
                        top: camera.y + selectedLayer.y * zoom,
                        width: selectedLayer.width * zoom,
                        height: selectedLayer.height * zoom,
                    }}
                >
                    {/* Top */}
                    <button 
                        className="absolute left-1/2 -translate-x-1/2 -top-8 size-5 rounded-full bg-primary/70 text-primary-foreground hover:bg-primary hover:scale-125 flex items-center justify-center pointer-events-auto transition-all"
                        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); handleAddNode('top', selectedLayer); }}
                        aria-label="Add a connected shape" title="Add a connected shape"
                    ><Plus className="size-3" /></button>
                    {/* Right */}
                    <button 
                        className="absolute top-1/2 -translate-y-1/2 -right-8 size-5 rounded-full bg-primary/70 text-primary-foreground hover:bg-primary hover:scale-125 flex items-center justify-center pointer-events-auto transition-all"
                        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); handleAddNode('right', selectedLayer); }}
                        aria-label="Add a connected shape" title="Add a connected shape"
                    ><Plus className="size-3" /></button>
                    {/* Bottom */}
                    <button 
                        className="absolute left-1/2 -translate-x-1/2 -bottom-8 size-5 rounded-full bg-primary/70 text-primary-foreground hover:bg-primary hover:scale-125 flex items-center justify-center pointer-events-auto transition-all"
                        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); handleAddNode('bottom', selectedLayer); }}
                        aria-label="Add a connected shape" title="Add a connected shape"
                    ><Plus className="size-3" /></button>
                    {/* Left */}
                    <button 
                        className="absolute top-1/2 -translate-y-1/2 -left-8 size-5 rounded-full bg-primary/70 text-primary-foreground hover:bg-primary hover:scale-125 flex items-center justify-center pointer-events-auto transition-all"
                        onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); handleAddNode('left', selectedLayer); }}
                        aria-label="Add a connected shape" title="Add a connected shape"
                    ><Plus className="size-3" /></button>
                </div>
            )}

            {embedPrompt && (
                <form
                    className="absolute z-[60] flex max-w-[calc(100vw-1rem)] gap-2 rounded-xl border bg-popover p-2 shadow-lg"
                    style={{
                        left: Math.max(8, Math.min(camera.x + embedPrompt.x * zoom, dimensions.width - 400)),
                        top: Math.max(70, Math.min(camera.y + embedPrompt.y * zoom, dimensions.height - 200)),
                    }}
                    onSubmit={(e) => {
                        e.preventDefault();
                        const url = safeUrl(new FormData(e.currentTarget).get('url'), ['http:', 'https:']);
                        if (!url) return void toast.error('That does not look like a web address.');
                        const newId = uuidv4();
                        addLayer({ id: newId, type: 'embed', x: embedPrompt.x, y: embedPrompt.y, width: 480, height: 320, embedUrl: toEmbedUrl(url), fill: '#ffffff' });
                        setActiveTool('select');
                        setSelectedLayerId(newId);
                        saveHistory();
                        setEmbedPrompt(null);
                    }}
                >
                    <Input name="url" autoFocus placeholder="Paste a web or YouTube link" className="w-64" onKeyDown={(e) => e.key === 'Escape' && setEmbedPrompt(null)} />
                    <Button type="submit">Embed</Button>
                    <Button type="button" variant="ghost" onClick={() => setEmbedPrompt(null)}>Cancel</Button>
                </form>
            )}

            {cursorChat && cursorChat.isOpen && (
                <div
                    className={`absolute z-[100] pointer-events-none select-none flex flex-col items-start transition-all duration-75 ease-out animate-cursor-chat-pop ${
                        !cursorChat.isEditing ? 'animate-cursor-chat-fade-out' : ''
                    }`}
                    style={{
                        left: `${cursorChat.x}px`,
                        top: `${cursorChat.y}px`,
                    }}
                >
                    {/* Beautiful custom Figma-style mouse cursor */}
                    <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                        className="drop-shadow-[0_2px_5px_rgba(0,0,0,0.35)]"
                    >
                        <path
                            d="M3 3L10.07 19.97L12.58 12.58L19.97 10.07L3 3Z"
                            fill="#8b5cf6"
                            stroke="#ffffff"
                            strokeWidth="2"
                            strokeLinejoin="miter"
                        />
                    </svg>

                    {/* Chat Bubble Container */}
                    <div className="ml-4 mt-3 flex flex-col pointer-events-auto items-start">
                        {/* Username label */}
                        <div className="bg-violet-700/95 backdrop-blur-sm text-[10px] text-violet-100 font-bold px-2.5 py-0.5 rounded-t-lg border-t border-x border-violet-500/30 w-fit select-none">
                            {session?.user?.name || 'You'}
                        </div>

                        {/* Speech bubble */}
                        <div className="flex items-center gap-2 bg-violet-600 border border-violet-500/80 text-white text-sm px-3.5 py-2 shadow-2xl rounded-r-xl rounded-bl-xl rounded-tl-none min-h-[38px] max-w-[280px] min-w-[140px] transform origin-top-left">
                            {cursorChat.isEditing ? (
                                <input
                                    ref={cursorChatInputRef}
                                    type="text"
                                    placeholder="Say something..."
                                    className="bg-transparent text-white placeholder-violet-200/50 border-none outline-none font-sans text-sm w-full py-0.5 focus:ring-0 focus:outline-none"
                                    value={cursorChat.text}
                                    onChange={(e) => {
                                        setCursorChat((prev) => {
                                            if (!prev) return null;
                                            return { ...prev, text: e.target.value };
                                        });
                                        resetCursorChatTimer(6000);
                                    }}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            e.currentTarget.blur();
                                        } else if (e.key === 'Escape') {
                                            e.preventDefault();
                                            setCursorChat(null);
                                        }
                                    }}
                                    onBlur={() => {
                                        setCursorChat((prev) => {
                                            if (!prev) return null;
                                            if (!prev.isEditing) return prev; // If already editing is set to false, don't execute blur logic
                                            if (prev.text.trim()) {
                                                return { ...prev, isEditing: false };
                                            }
                                            return null;
                                        });
                                    }}
                                />
                            ) : (
                                <span className="break-words whitespace-pre-wrap font-sans text-sm font-medium pr-1 select-text">
                                    {cursorChat.text}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {isDraggingFile && (
                <div className="absolute inset-0 bg-primary/10 border-2 border-dashed border-primary rounded-2xl m-4 flex flex-col items-center justify-center gap-3 z-[100] pointer-events-none animate-in fade-in zoom-in duration-200">
                    <div className="bg-primary p-4 rounded-full">
                        <Shapes className="size-6 text-primary-foreground" />
                    </div>
                    <span className="font-medium text-primary">Drop images or PDFs here</span>
                </div>
            )}

            {uploadProgress !== null && (
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-popover border p-6 rounded-2xl shadow-lg flex flex-col items-center gap-4 z-[110] min-w-[280px]">
                    <div className="flex items-center gap-2">
                        <Loader2 className="w-5 h-5 text-violet-400 animate-spin" />
                        <span className="font-bold text-sm">Adding PDF…</span>
                    </div>
                    <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                        <div
                            className="bg-violet-600 h-full rounded-full transition-all duration-150 ease-out"
                            style={{ width: `${uploadProgress}%` }}
                        ></div>
                    </div>
                    <span className="text-xs text-slate-400 font-semibold">{uploadProgress}%</span>
                </div>
            )}

            <Stage
                ref={stageRef}
                width={dimensions.width} height={dimensions.height}
                className={`touch-none ${['select', 'hand', 'object-eraser'].includes(activeTool) ? '' : activeTool === 'text' ? 'cursor-text' : 'cursor-crosshair'}`}
                x={camera.x} y={camera.y} scaleX={zoom} scaleY={zoom}
                draggable={activeTool === 'hand' || (isReadOnly && activeTool === 'select')}
                onContextMenu={(e) => {
                    e.evt.preventDefault();
                    if (isReadOnly || isLocked) return;
                    if (e.target !== stageRef.current && e.target.name() !== 'background' && selectedLayerIds.length === 0) {
                        const id = e.target.id() || e.target.parent?.id();
                        if (id) {
                            setSelectedLayerIds([id]);
                            setSelectedLayerId(id);
                        }
                    }
                    setContextMenuPos({ x: e.evt.clientX, y: e.evt.clientY });
                }}
                onWheel={handleWheel}
                onDragMove={(e) => { if (e.target === stageRef.current) setCamera({ x: e.target.x(), y: e.target.y() }); }}
                onMouseDown={handlePointerDown} onMouseMove={handlePointerMove} onMouseUp={handlePointerUp}
                onTouchStart={handleTouchStart as any} onTouchMove={handleTouchMove as any} onTouchEnd={handleTouchEnd as any}
            >
                <KonvaLayer>
                    {(() => {
                        const viewportTopX = -camera.x / zoom;
                        const viewportTopY = -camera.y / zoom;
                        const viewportWidth = dimensions.width / zoom;
                        const viewportHeight = dimensions.height / zoom;
                        const viewportBottomX = viewportTopX + viewportWidth;
                        const viewportBottomY = viewportTopY + viewportHeight;
                        
                        // Buffer depends on zoom, so it's wider when zoomed in and smaller when zoomed out
                        const buffer = 1000 / zoom; 
                        const isLowDetail = zoom < 0.4;

                        const isLayerVisible = (layer: Layer) => {
                            let lx = layer.x;
                            let ly = layer.y;
                            let lw = layer.width || 0;
                            let lh = layer.height || 0;

                            if (layer.type === 'pen' || layer.type === 'pencil' || layer.type === 'eraser' || layer.type === 'straight-line' || layer.type === 'arrow') {
                                if (layer.points && layer.points.length > 0) {
                                    let minX = layer.points[0];
                                    let minY = layer.points[1];
                                    let maxX = layer.points[0];
                                    let maxY = layer.points[1];
                                    for (let i = 0; i < layer.points.length; i += 2) {
                                        if (layer.points[i] < minX) minX = layer.points[i];
                                        if (layer.points[i] > maxX) maxX = layer.points[i];
                                        if (layer.points[i+1] < minY) minY = layer.points[i+1];
                                        if (layer.points[i+1] > maxY) maxY = layer.points[i+1];
                                    }
                                    lx = lx + minX;
                                    ly = ly + minY;
                                    lw = maxX - minX;
                                    lh = maxY - minY;
                                }
                            }
                            
                            // Bounding box collision detection
                            return (
                                lx + lw >= viewportTopX - buffer &&
                                lx <= viewportBottomX + buffer &&
                                ly + lh >= viewportTopY - buffer &&
                                ly <= viewportBottomY + buffer
                            );
                        };

                        const sortedLayers = [...layers].sort((a, b) => {
                            if (a.type === 'frame' && b.type !== 'frame') return -1;
                            if (a.type !== 'frame' && b.type === 'frame') return 1;
                            const za = a.zIndex || 0;
                            const zb = b.zIndex || 0;
                            return za - zb;
                        }).filter(isLayerVisible);

                        return sortedLayers.map((layer) => (
                            <LayerRenderer
                                key={layer.id}
                                layer={layer}
                                isSelected={selectedLayerIds.includes(layer.id) && (activeTool === 'select' || activeTool === 'lasso')}
                                isLocked={isLocked}
                                isSketchMode={isSketchMode}
                                isLowDetail={isLowDetail}
                                isMagneticTarget={isDrawing && activeShape === 'arrow' && activeSnapPoint?.elementId === layer.id}
                                activeTool={activeTool}
                                onDragEnd={handleLayerDragEnd}
                                onDragMove={handleLayerDragMove}
                                onClick={handleLayerClick}
                                isReadOnly={isReadOnly}
                                onDblClick={handleLayerDblClick}
                                onTextDblClick={handleTextDblClick}
                                onMouseEnter={handleMouseEnter}
                                onMouseLeave={handleMouseLeave}
                                onTransform={handleLayerTransform}
                                onTransformEnd={handleLayerTransformEnd}
                                onPdfPageChange={handlePdfPageChange}
                            />
                        ));
                    })()}

                    {laserPoints.length > 0 && (
                        <Line points={laserPoints} stroke="#ef4444" strokeWidth={6} tension={0.5} lineCap="round" lineJoin="round" shadowColor="#ef4444" shadowBlur={15} />
                    )}

                    {lassoPoints.length > 0 && !isLocked && (
                        <Line points={lassoPoints} stroke="#4f46e5" strokeWidth={2} dash={[5, 5]} closed fill="rgba(79, 70, 229, 0.1)" />
                    )}

                    {isDrawing && activeShape === 'arrow' && activeSnapPoint && (
                        <Circle
                            x={activeSnapPoint.x}
                            y={activeSnapPoint.y}
                            radius={5}
                            fill="#3b82f6"
                            stroke="#ffffff"
                            strokeWidth={2}
                            shadowColor="black"
                            shadowBlur={4}
                            shadowOpacity={0.5}
                        />
                    )}

                    {selectionBox && !isLocked && (
                        <Rect
                            x={selectionBox.width < 0 ? selectionBox.x + selectionBox.width : selectionBox.x}
                            y={selectionBox.height < 0 ? selectionBox.y + selectionBox.height : selectionBox.y}
                            width={Math.abs(selectionBox.width)} height={Math.abs(selectionBox.height)}
                            fill="rgba(79, 70, 229, 0.1)" stroke="#4f46e5" strokeWidth={1 / zoom}
                        />
                    )}

                    {activeGuides.map((guide, i) => (
                        <Line
                            key={`guide-${i}`}
                            points={guide.line}
                            stroke="#ef4444" // red-500
                            strokeWidth={1 / zoom}
                            dash={[4, 4]}
                        />
                    ))}

                    {(activeTool === 'select' || activeTool === 'lasso') && selectedLayerIds.length > 0 && !isLocked && (
                        <Transformer ref={transformerRef} boundBoxFunc={(oldBox, newBox) => newBox.width < 5 || newBox.height < 5 ? oldBox : newBox} />
                    )}

                    {activeSnapPoint && (
                        <Circle
                            x={activeSnapPoint.x}
                            y={activeSnapPoint.y}
                            radius={6}
                            fill="#3b82f6"
                            stroke="#ffffff"
                            strokeWidth={1.5}
                            shadowColor="#3b82f6"
                            shadowBlur={6}
                        />
                    )}

                    {hoveredShapeId && (
                        <Group>
                            {(() => {
                                const hl = layers.find(l => l.id === hoveredShapeId);
                                if (!hl) return null;
                                const snaps = getSnapPoints(hl);
                                const getArrowPoints = (type: 'top' | 'right' | 'bottom' | 'left', x: number, y: number) => {
                                    const len = 12 * (1 / zoom);
                                    const gap = 14 * (1 / zoom);
                                    switch (type) {
                                        case 'top': return [x, y - gap, x, y - gap - len];
                                        case 'bottom': return [x, y + gap, x, y + gap + len];
                                        case 'left': return [x - gap, y, x - gap - len, y];
                                        case 'right': return [x + gap, y, x + gap + len, y];
                                    }
                                };
                                return snaps.map((snap, idx) => (
                                    <Arrow
                                        key={`connector-${hoveredShapeId}-${idx}`}
                                        points={getArrowPoints(snap.type, snap.x, snap.y)}
                                        stroke="#3b82f6"
                                        fill="#3b82f6"
                                        strokeWidth={2.5 * (1 / zoom)}
                                        pointerLength={5 * (1 / zoom)}
                                        pointerWidth={5 * (1 / zoom)}
                                        onMouseEnter={(e) => {
                                            if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
                                            const stage = e.target.getStage();
                                            if (stage) stage.container().style.cursor = 'pointer';
                                            const shape = e.target as Konva.Shape;
                                            shape.stroke('#2563eb');
                                            shape.fill('#2563eb');
                                            shape.getLayer()?.batchDraw();
                                        }}
                                        onMouseLeave={(e) => {
                                            if (hoverTimeoutRef.current) clearTimeout(hoverTimeoutRef.current);
                                            hoverTimeoutRef.current = setTimeout(() => {
                                                setHoveredShapeId(null);
                                            }, 800);
                                            const stage = e.target.getStage();
                                            if (stage) stage.container().style.cursor = 'default';
                                            const shape = e.target as Konva.Shape;
                                            shape.stroke('#3b82f6');
                                            shape.fill('#3b82f6');
                                            shape.getLayer()?.batchDraw();
                                        }}
                                        onMouseDown={(e) => {
                                            e.cancelBubble = true;
                                            setSelectedLayerId(null);
                                            setIsDrawing(true);
                                            const newId = uuidv4();
                                            currentShapeId.current = newId;

                                            addLayer({
                                                id: newId,
                                                type: 'arrow',
                                                x: snap.x,
                                                y: snap.y,
                                                width: 0,
                                                height: 0,
                                                fill: activeColor,
                                                opacity: activeOpacity,
                                                startBinding: { elementId: hoveredShapeId, snapPoint: snap.type }
                                            });
                                        }}
                                    />
                                ));
                            })()}
                        </Group>
                    )}
                </KonvaLayer>
            </Stage>
            <CommentOverlay />
            <LiveCursors />
            {contextMenuPos && (
                <CanvasContextMenu 
                    isOpen={!!contextMenuPos}
                    x={contextMenuPos.x}
                    y={contextMenuPos.y}
                    isGroupSelected={!!(selectedLayerId && layers.find(l => l.id === selectedLayerId)?.type === 'group')}
                    canGroup={selectedLayerIds.length > 1}
                    hasSelection={selectedLayerIds.length > 0}
                    onClose={() => setContextMenuPos(null)}
                    onBringToFront={() => selectedLayerIds.forEach(id => bringToFront(id))}
                    onSendToBack={() => selectedLayerIds.forEach(id => sendToBack(id))}
                    onGroup={() => groupLayers(selectedLayerIds)}
                    onUngroup={() => selectedLayerId && ungroupLayers(selectedLayerId)}
                    onCopyMermaid={() => {
                        const code = exportToMermaid(layers.filter(l => selectedLayerIds.includes(l.id)));
                        navigator.clipboard.writeText(code);
                        toast.success("Mermaid copied");
                    }}
                    onDelete={() => useCanvasStore.getState().deleteLayers(selectedLayerIds)}
                />
            )}
            <SummaryExplainerDrawer />
        </div>
    );
}
