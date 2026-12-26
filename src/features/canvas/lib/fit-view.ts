import type { Layer } from '../types';

/** Bounding box of layers in board coordinates, or null when there is nothing to measure. */
export function getBounds(layers: Layer[]) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const { x, y, width = 0, height = 0, points } of layers) {
        const xs = [x, x + width];
        const ys = [y, y + height];
        points?.forEach((value, i) => (i % 2 ? ys.push(y + value) : xs.push(x + value)));
        for (const value of xs) { minX = Math.min(minX, value); maxX = Math.max(maxX, value); }
        for (const value of ys) { minY = Math.min(minY, value); maxY = Math.max(maxY, value); }
    }
    return minX === Infinity ? null : { minX, minY, maxX, maxY };
}

/** Camera and zoom that show all layers, never magnified beyond 100%. */
export function fitView(layers: Layer[], screen: { width: number; height: number }, padding = 100) {
    const bounds = getBounds(layers);
    if (!bounds) return { zoom: 1, camera: { x: 0, y: 0 } };
    const width = Math.max(1, bounds.maxX - bounds.minX);
    const height = Math.max(1, bounds.maxY - bounds.minY);
    const zoom = Math.max(0.1, Math.min(1, (screen.width - padding * 2) / width, (screen.height - padding * 2) / height));
    return {
        zoom,
        camera: {
            x: screen.width / 2 - (bounds.minX + width / 2) * zoom,
            y: screen.height / 2 - (bounds.minY + height / 2) * zoom,
        },
    };
}
