'use client';

import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from '@/features/canvas/constants';
import { animateView, targetView } from '@/features/canvas/lib/animate-view';
import { fitView } from '@/features/canvas/lib/fit-view';
import { Map as MapIcon, Maximize, Redo2, Undo2, ZoomIn, ZoomOut } from 'lucide-react';
import { Reveal } from '@/shared/components/Reveal';
import { ToolButton } from '@/shared/components/ToolButton';
import { useState, useRef, useEffect } from 'react';

const PADDING = 1000; // Extra padding around the world bounds

function MinimapOverlay() {
    const { layers, camera, zoom, setCamera } = useCanvasStore();
    const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
    const svgRef = useRef<SVGSVGElement>(null);
    const isDragging = useRef(false);

    useEffect(() => {
        const updateDimensions = () => {
            setDimensions({ width: window.innerWidth, height: window.innerHeight });
        };
        updateDimensions();
        window.addEventListener('resize', updateDimensions);
        return () => window.removeEventListener('resize', updateDimensions);
    }, []);

    if (dimensions.width === 0) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    layers.forEach(layer => {
        const x = layer.x;
        const y = layer.y;
        const w = layer.width || 0;
        const h = layer.height || 0;
        
        if (layer.points && layer.points.length > 0) {
            for (let i = 0; i < layer.points.length; i += 2) {
                const px = x + layer.points[i];
                const py = y + layer.points[i+1];
                if (px < minX) minX = px;
                if (px > maxX) maxX = px;
                if (py < minY) minY = py;
                if (py > maxY) maxY = py;
            }
        } else {
            const left = Math.min(x, x + w);
            const right = Math.max(x, x + w);
            const top = Math.min(y, y + h);
            const bottom = Math.max(y, y + h);
            if (left < minX) minX = left;
            if (right > maxX) maxX = right;
            if (top < minY) minY = top;
            if (bottom > maxY) maxY = bottom;
        }
    });

    if (minX === Infinity) {
        minX = 0; minY = 0; maxX = 1000; maxY = 1000;
    }

    const viewportX = -camera.x / zoom;
    const viewportY = -camera.y / zoom;
    const viewportW = dimensions.width / zoom;
    const viewportH = dimensions.height / zoom;

    minX = Math.min(minX, viewportX) - PADDING;
    minY = Math.min(minY, viewportY) - PADDING;
    maxX = Math.max(maxX, viewportX + viewportW) + PADDING;
    maxY = Math.max(maxY, viewportY + viewportH) + PADDING;

    const worldWidth = maxX - minX;
    const worldHeight = maxY - minY;

    const scale = Math.min(200 / worldWidth, 120 / worldHeight); // Fit in the small box
    
    const mapWidth = worldWidth * scale;
    const mapHeight = worldHeight * scale;

    const worldToMinimap = (wx: number, wy: number) => {
        return {
            x: (wx - minX) * scale,
            y: (wy - minY) * scale
        };
    };

    const updateCamera = (e: React.PointerEvent) => {
        if (!svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const mx = e.clientX - rect.left;
        const my = e.clientY - rect.top;

        const wx = (mx / scale) + minX;
        const wy = (my / scale) + minY;

        const newCamX = -(wx * zoom) + (dimensions.width / 2);
        const newCamY = -(wy * zoom) + (dimensions.height / 2);

        setCamera({ x: newCamX, y: newCamY });
    };

    const handlePointerDown = (e: React.PointerEvent) => {
        isDragging.current = true;
        updateCamera(e);
        if (svgRef.current) svgRef.current.setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent) => {
        if (!isDragging.current) return;
        updateCamera(e);
    };

    const handlePointerUp = (e: React.PointerEvent) => {
        isDragging.current = false;
        if (svgRef.current && svgRef.current.hasPointerCapture(e.pointerId)) {
            svgRef.current.releasePointerCapture(e.pointerId);
        }
    };

    return (
        <div className="bg-popover rounded-xl shadow-sm border p-2 w-56 h-36 relative overflow-hidden select-none flex items-center justify-center">
            <div 
                className="border bg-white overflow-hidden rounded cursor-crosshair touch-none relative"
                style={{ width: mapWidth, height: mapHeight }}
            >
                <svg
                    ref={svgRef}
                    width={mapWidth}
                    height={mapHeight}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    className="w-full h-full"
                >
                    {layers.map(layer => {
                        if (layer.type === 'pen' || layer.type === 'pencil' || layer.type === 'eraser') {
                            if (!layer.points || layer.points.length === 0) return null;
                            let lMinX = Infinity, lMinY = Infinity, lMaxX = -Infinity, lMaxY = -Infinity;
                            for (let i = 0; i < layer.points.length; i += 2) {
                                const px = layer.x + layer.points[i];
                                const py = layer.y + layer.points[i+1];
                                if (px < lMinX) lMinX = px;
                                if (px > lMaxX) lMaxX = px;
                                if (py < lMinY) lMinY = py;
                                if (py > lMaxY) lMaxY = py;
                            }
                            const pos = worldToMinimap(lMinX, lMinY);
                            const sizeX = (lMaxX - lMinX) * scale;
                            const sizeY = (lMaxY - lMinY) * scale;
                            return <rect key={layer.id} x={pos.x} y={pos.y} width={Math.max(1, sizeX)} height={Math.max(1, sizeY)} fill={layer.stroke || layer.fill || '#475569'} opacity={0.6} />;
                        }

                        if (layer.type === 'arrow' || layer.type === 'straight-line') {
                            const pts = layer.points || [0, 0, layer.width || 0, layer.height || 0];
                            const p1 = worldToMinimap(layer.x + pts[0], layer.y + pts[1]);
                            const p2 = worldToMinimap(layer.x + pts[2], layer.y + pts[3]);
                            return <line key={layer.id} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke={layer.fill || '#475569'} strokeWidth={Math.max(1, (layer.penSize || 4) * scale)} opacity={0.8} />;
                        }

                        const pos = worldToMinimap(Math.min(layer.x, layer.x + (layer.width || 0)), Math.min(layer.y, layer.y + (layer.height || 0)));
                        const width = Math.abs(layer.width || 0) * scale;
                        const height = Math.abs(layer.height || 0) * scale;

                        if (layer.type === 'ellipse') {
                            return <ellipse key={layer.id} cx={pos.x + width/2} cy={pos.y + height/2} rx={width/2} ry={height/2} fill={layer.fill || '#475569'} opacity={0.8} />;
                        }

                        return <rect key={layer.id} x={pos.x} y={pos.y} width={Math.max(1, width)} height={Math.max(1, height)} fill={layer.fill || (layer.type === 'embed' ? '#1e293b' : '#475569')} opacity={0.8} />;
                    })}

                    <rect 
                        x={(viewportX - minX) * scale} 
                        y={(viewportY - minY) * scale} 
                        width={viewportW * scale} 
                        height={viewportH * scale} 
                        fill="rgba(139, 92, 246, 0.15)"
                        stroke="#8b5cf6"
                        strokeWidth={1.5}
                        className="pointer-events-none"
                    />
                </svg>
            </div>
        </div>
    );
}

export default function ZoomHUD() {
    const { zoom, layers, undo, redo, history, historyStep, isLocked, isReadOnly } = useCanvasStore();
    const [showMinimap, setShowMinimap] = useState(false);

    // Keep the middle of the screen where it is while zooming.
    const zoomTo = (next: number) => {
        const { zoom, camera } = targetView();
        const clamped = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
        const center = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
        animateView({ zoom: clamped, camera: { x: center.x - ((center.x - camera.x) / zoom) * clamped, y: center.y - ((center.y - camera.y) / zoom) * clamped } });
    };
    const showEverything = () => animateView(fitView(layers, { width: window.innerWidth, height: window.innerHeight }));

    return (
        <>
            {!isReadOnly && (
                <div className="absolute top-16 left-2 z-[90] flex animate-in fade-in duration-300 ease-out md:slide-in-from-bottom-4 rounded-xl border bg-popover p-1 shadow-sm md:top-auto md:bottom-3 md:left-3">
                    <ToolButton size="sm" icon={<Undo2 />} label="Undo" shortcut="Ctrl Z" onClick={undo} disabled={historyStep === 0 || isLocked} />
                    <ToolButton size="sm" icon={<Redo2 />} label="Redo" shortcut="Ctrl Y" onClick={redo} disabled={historyStep >= history.length - 1 || isLocked} />
                </div>
            )}
            <div className="absolute right-3 bottom-3 z-[90] hidden flex-col items-end gap-2 animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out md:flex">
                <Reveal open={showMinimap} from="bottom"><MinimapOverlay /></Reveal>
                <div className="flex items-center rounded-xl border bg-popover p-1 shadow-sm">
                    <ToolButton size="sm" icon={<MapIcon />} label="Overview map" onClick={() => setShowMinimap(!showMinimap)} className={showMinimap ? 'bg-accent text-foreground' : ''} />
                    <ToolButton size="sm" icon={<Maximize />} label="Show everything" onClick={showEverything} />
                    <div className="mx-1 h-5 w-px bg-border" />
                    <ToolButton size="sm" icon={<ZoomOut />} label="Zoom out" onClick={() => zoomTo(targetView().zoom / ZOOM_STEP)} />
                    <button type="button" title="Back to 100%" onClick={() => zoomTo(1)} className="h-8 w-12 rounded-md text-xs font-medium tabular-nums text-muted-foreground hover:bg-accent hover:text-foreground">
                        {Math.round(zoom * 100)}%
                    </button>
                    <ToolButton size="sm" icon={<ZoomIn />} label="Zoom in" onClick={() => zoomTo(targetView().zoom * ZOOM_STEP)} />
                </div>
            </div>
        </>
    );
}
