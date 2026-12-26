'use client';

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { addPoint, boxOf, inBox, moveStroke, strokePath, strokesInLasso, touchesStroke } from '../lib/ink';
import { PAGE_WIDTH, type Stroke } from '../types';
import { useNoteTools } from '../store/useNoteTools';
import { StrokePath } from './StaticPage';

export type Viewport = { pan: (dx: number, dy: number) => void; zoomBy: (factor: number, clientX: number, clientY: number) => void };

type Props = {
    strokes: Stroke[];
    selected: string[];
    onSelect: (ids: string[]) => void;
    onChange: (strokes: Stroke[]) => void;
    viewport: Viewport;
};

type Point = { x: number; y: number };
type Gesture =
    | { kind: 'draw'; pointerId: number; stroke: Stroke; type: string }
    | { kind: 'erase'; pointerId: number; type: string }
    | { kind: 'lasso'; pointerId: number; loop: Point[]; type: string }
    | { kind: 'move'; pointerId: number; from: Point; dx: number; dy: number; type: string };

/** Longest stroke before it is split, below what the server accepts. */
const MAX_VALUES = 27_000;
/** `buttons` bit reported by the eraser end of a stylus. */
const ERASER_BUTTON = 32;

export default function InkLayer({ strokes, selected, onSelect, onChange, viewport }: Props) {
    const { tool, pen, highlighter, eraserSize, fingerDraws, stylusSeen, set } = useNoteTools();
    const svg = useRef<SVGSVGElement>(null);
    const livePath = useRef<SVGPathElement>(null);
    const cursor = useRef<SVGCircleElement>(null);
    const gesture = useRef<Gesture | null>(null);
    const touches = useRef(new Map<number, Point>());
    const frame = useRef(0);
    const [erased, setErased] = useState<ReadonlySet<string>>(new Set());
    const erasedNow = useRef(new Set<string>());
    const [offset, setOffset] = useState<Point | null>(null);

    const active = tool !== 'type';
    const drawWithFinger = fingerDraws ?? !stylusSeen;

    useEffect(() => () => cancelAnimationFrame(frame.current), []);

    const toPage = (event: { clientX: number; clientY: number }): Point => {
        const rect = svg.current!.getBoundingClientRect();
        const scale = rect.width / PAGE_WIDTH;
        return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
    };

    // The stroke being drawn skips React, so the ink keeps up with the pen.
    const paintLive = () => {
        frame.current = 0;
        const current = gesture.current;
        const path = livePath.current;
        if (!path) return;
        if (current?.kind === 'draw') {
            const isPen = current.stroke.tool === 'pen';
            path.setAttribute('d', strokePath(current.stroke, false));
            path.setAttribute('fill', current.stroke.color);
            path.setAttribute('fill-opacity', isPen ? '1' : '0.4');
            path.setAttribute('stroke', 'none');
        } else if (current?.kind === 'lasso') {
            path.setAttribute('d', `M${current.loop.map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}`);
            path.setAttribute('fill', '#7c3aed');
            path.setAttribute('fill-opacity', '0.08');
            path.setAttribute('stroke', '#7c3aed');
        } else path.setAttribute('d', '');
    };
    const repaint = () => void (frame.current ||= requestAnimationFrame(paintLive));

    const eraseAt = (point: Point) => {
        const hit = strokes.filter((stroke) => !erasedNow.current.has(stroke.id) && touchesStroke(stroke, point, eraserSize / 2));
        if (!hit.length) return;
        hit.forEach((stroke) => erasedNow.current.add(stroke.id));
        setErased(new Set(erasedNow.current));
    };

    const cancel = () => {
        gesture.current = null;
        erasedNow.current.clear();
        setErased(new Set());
        setOffset(null);
        repaint();
    };

    const start = (event: ReactPointerEvent) => {
        if (!active || (event.pointerType === 'mouse' && event.button !== 0)) return;
        event.preventDefault();
        svg.current!.setPointerCapture(event.pointerId);
        if (event.pointerType === 'pen' && !stylusSeen) set({ stylusSeen: true });

        if (event.pointerType === 'touch') {
            // A hand resting on the screen while the stylus writes.
            if (gesture.current && gesture.current.type === 'pen') return;
            touches.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            if (touches.current.size > 1) return cancel();
            if (!drawWithFinger) return;
        } else if (gesture.current) cancel();

        const point = toPage(event);
        const base = { pointerId: event.pointerId, type: event.pointerType };
        if (tool === 'eraser' || event.buttons & ERASER_BUTTON) {
            gesture.current = { kind: 'erase', ...base };
            eraseAt(point);
        } else if (tool === 'lasso') {
            const box = boxOf(strokes.filter((stroke) => selected.includes(stroke.id)), 12);
            if (box && inBox(box, point)) gesture.current = { kind: 'move', from: point, dx: 0, dy: 0, ...base };
            else {
                onSelect([]);
                gesture.current = { kind: 'lasso', loop: [point], ...base };
            }
        } else {
            const ink = tool === 'pen' ? pen : highlighter;
            const stroke: Stroke = { id: crypto.randomUUID(), tool: tool as 'pen' | 'highlighter', color: ink.color, size: ink.size, points: [] };
            addPoint(stroke.points, point.x, point.y, event.pointerType === 'pen' ? event.pressure || 0.5 : 0.5);
            gesture.current = { kind: 'draw', stroke, ...base };
        }
        repaint();
    };

    const move = (event: ReactPointerEvent) => {
        if (tool === 'eraser' && cursor.current && event.pointerType !== 'touch') {
            const { x, y } = toPage(event);
            cursor.current.setAttribute('cx', String(x));
            cursor.current.setAttribute('cy', String(y));
        }
        const previous = touches.current.get(event.pointerId);
        if (previous && !gesture.current) return moveView(event, previous);

        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId) return;
        // Browsers bundle fast pen movement; use every sample for smooth curves.
        const native = event.nativeEvent;
        const samples = native.getCoalescedEvents?.() ?? [];
        for (const sample of samples.length ? samples : [native]) {
            const point = toPage(sample);
            if (current.kind === 'draw') {
                if (event.shiftKey) current.stroke.points.length = 3;
                addPoint(current.stroke.points, point.x, point.y, event.pointerType === 'pen' ? sample.pressure || 0.5 : 0.5);
            } else if (current.kind === 'erase') eraseAt(point);
            else if (current.kind === 'lasso') current.loop.push(point);
            else {
                current.dx = point.x - current.from.x;
                current.dy = point.y - current.from.y;
            }
        }
        if (current.kind === 'move') setOffset({ x: current.dx, y: current.dy });
        if (current.kind === 'draw' && current.stroke.points.length > MAX_VALUES) return finish(event);
        repaint();
    };

    /** One finger scrolls and two fingers zoom, whenever they are not drawing. */
    const moveView = (event: ReactPointerEvent, previous: Point) => {
        const next = { x: event.clientX, y: event.clientY };
        const all = touches.current;
        const other = [...all].find(([id]) => id !== event.pointerId)?.[1];
        all.set(event.pointerId, next);
        const share = other ? 2 : 1;
        viewport.pan((previous.x - next.x) / share, (previous.y - next.y) / share);
        if (!other) return;
        const before = Math.hypot(previous.x - other.x, previous.y - other.y);
        const after = Math.hypot(next.x - other.x, next.y - other.y);
        if (before > 10) viewport.zoomBy(after / before, (next.x + other.x) / 2, (next.y + other.y) / 2);
    };

    const finish = (event: ReactPointerEvent) => {
        touches.current.delete(event.pointerId);
        const current = gesture.current;
        if (!current || current.pointerId !== event.pointerId) return;
        gesture.current = null;
        if (current.kind === 'draw') {
            // A new object, because the path is cached per stroke.
            onChange([...strokes, { ...current.stroke, points: [...current.stroke.points] }]);
        } else if (current.kind === 'erase') {
            const gone = new Set(erasedNow.current);
            if (gone.size) onChange(strokes.filter((stroke) => !gone.has(stroke.id)));
            erasedNow.current.clear();
            setErased(new Set());
        } else if (current.kind === 'lasso') onSelect(strokesInLasso(strokes, current.loop));
        else {
            setOffset(null);
            if (Math.hypot(current.dx, current.dy) > 1) {
                onChange(strokes.map((stroke) => (selected.includes(stroke.id) ? moveStroke(stroke, current.dx, current.dy) : stroke)));
            }
        }
        repaint();
    };

    const selection = boxOf(strokes.filter((stroke) => selected.includes(stroke.id)), 8);
    const shift = offset ? `translate(${offset.x} ${offset.y})` : undefined;
    return (
        <svg
            ref={svg}
            className="note-ink select-none"
            style={{ pointerEvents: active ? 'auto' : 'none', touchAction: 'none', cursor: tool === 'eraser' ? 'none' : 'crosshair', WebkitUserSelect: 'none' }}
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={(event) => {
                touches.current.delete(event.pointerId);
                if (gesture.current?.pointerId === event.pointerId) cancel();
            }}
            onPointerEnter={() => cursor.current?.setAttribute('visibility', 'visible')}
            onPointerLeave={() => cursor.current?.setAttribute('visibility', 'hidden')}
            onContextMenu={(event) => event.preventDefault()}
        >
            {strokes.map((stroke) =>
                erased.has(stroke.id) ? null : shift && selected.includes(stroke.id)
                    ? <g key={stroke.id} transform={shift}><StrokePath stroke={stroke} /></g>
                    : <StrokePath key={stroke.id} stroke={stroke} />
            )}
            <path ref={livePath} strokeWidth={1.5} strokeDasharray="5 4" pointerEvents="none" />
            {tool === 'lasso' && selection && (
                <rect
                    transform={shift}
                    x={selection.minX}
                    y={selection.minY}
                    width={selection.maxX - selection.minX}
                    height={selection.maxY - selection.minY}
                    rx={6}
                    fill="#7c3aed"
                    fillOpacity={0.05}
                    stroke="#7c3aed"
                    strokeDasharray="5 4"
                    style={{ cursor: 'move' }}
                />
            )}
            {tool === 'eraser' && <circle ref={cursor} r={eraserSize / 2} visibility="hidden" fill="#fff" fillOpacity={0.6} stroke="#64748b" pointerEvents="none" />}
        </svg>
    );
}
