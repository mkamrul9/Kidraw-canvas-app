import { getStroke } from 'perfect-freehand';
import type { Stroke } from '../types';

export type Box = { minX: number; minY: number; maxX: number; maxY: number };
type Point = { x: number; y: number };

/** Pressure a mouse or finger reports. A stroke made only of these gets its width from speed. */
const NO_PRESSURE = 0.5;

const paths = new WeakMap<Stroke, string>();
const boxes = new WeakMap<Stroke, Box>();

/** SVG path of a stroke. `finished` closes the tip; leave it off while the pen is still down. */
export function strokePath(stroke: Stroke, finished = true): string {
    const cached = finished && paths.get(stroke);
    if (cached) return cached;
    const input: [number, number, number][] = [];
    let simulatePressure = true;
    for (let i = 0; i < stroke.points.length; i += 3) {
        const pressure = stroke.points[i + 2];
        if (pressure !== NO_PRESSURE) simulatePressure = false;
        input.push([stroke.points[i], stroke.points[i + 1], pressure]);
    }
    const isPen = stroke.tool === 'pen';
    const outline = getStroke(input, {
        size: stroke.size,
        thinning: isPen ? 0.5 : 0,
        smoothing: 0.5,
        streamline: 0.35,
        simulatePressure: isPen && simulatePressure,
        last: finished,
    });
    const path = outlinePath(outline);
    if (finished) paths.set(stroke, path);
    return path;
}

function outlinePath(outline: number[][]): string {
    if (outline.length < 3) return '';
    const n = (value: number) => value.toFixed(1);
    let path = `M${n(outline[0][0])} ${n(outline[0][1])}Q`;
    for (let i = 0; i < outline.length; i++) {
        const [x0, y0] = outline[i];
        const [x1, y1] = outline[(i + 1) % outline.length];
        path += `${n(x0)} ${n(y0)} ${n((x0 + x1) / 2)} ${n((y0 + y1) / 2)} `;
    }
    return path + 'Z';
}

export function strokeBox(stroke: Stroke): Box {
    const cached = boxes.get(stroke);
    if (cached) return cached;
    const box: Box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (let i = 0; i < stroke.points.length; i += 3) {
        box.minX = Math.min(box.minX, stroke.points[i]);
        box.maxX = Math.max(box.maxX, stroke.points[i]);
        box.minY = Math.min(box.minY, stroke.points[i + 1]);
        box.maxY = Math.max(box.maxY, stroke.points[i + 1]);
    }
    boxes.set(stroke, box);
    return box;
}

export function boxOf(strokes: Stroke[], padding = 0): Box | null {
    if (!strokes.length) return null;
    const all = strokes.map(strokeBox);
    return {
        minX: Math.min(...all.map((box) => box.minX)) - padding,
        minY: Math.min(...all.map((box) => box.minY)) - padding,
        maxX: Math.max(...all.map((box) => box.maxX)) + padding,
        maxY: Math.max(...all.map((box) => box.maxY)) + padding,
    };
}

export const inBox = (box: Box, { x, y }: Point) => x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY;

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Whether a round eraser touches the stroke. */
export function touchesStroke(stroke: Stroke, point: Point, radius: number): boolean {
    const reach = radius + stroke.size / 2;
    const box = strokeBox(stroke);
    if (point.x < box.minX - reach || point.x > box.maxX + reach || point.y < box.minY - reach || point.y > box.maxY + reach) return false;
    const { points } = stroke;
    for (let i = 0; i < points.length; i += 3) {
        const next = i + 3 < points.length ? i + 3 : i;
        if (segmentDistance(point.x, point.y, points[i], points[i + 1], points[next], points[next + 1]) <= reach) return true;
    }
    return false;
}

function insidePolygon(polygon: Point[], x: number, y: number): boolean {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i];
        const b = polygon[j];
        if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

/** Strokes with more than half of their points inside the loop. */
export function strokesInLasso(strokes: Stroke[], polygon: Point[]): string[] {
    if (polygon.length < 3) return [];
    return strokes
        .filter((stroke) => {
            let inside = 0;
            for (let i = 0; i < stroke.points.length; i += 3) if (insidePolygon(polygon, stroke.points[i], stroke.points[i + 1])) inside++;
            return inside * 2 > stroke.points.length / 3;
        })
        .map((stroke) => stroke.id);
}

const round = (value: number) => Math.round(value * 10) / 10;

export const moveStroke = (stroke: Stroke, dx: number, dy: number): Stroke => ({
    ...stroke,
    points: stroke.points.map((value, i) => (i % 3 === 0 ? round(value + dx) : i % 3 === 1 ? round(value + dy) : value)),
});

/** Adds a sample unless the pen has hardly moved. Returns whether it was added. */
export function addPoint(points: number[], x: number, y: number, pressure: number): boolean {
    const last = points.length - 3;
    if (last >= 0 && Math.hypot(x - points[last], y - points[last + 1]) < 0.6) return false;
    points.push(round(x), round(y), Math.round(pressure * 100) / 100);
    return true;
}
