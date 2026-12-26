import { useCanvasStore } from '../store/useCanvasStore';

type View = { zoom: number; camera: { x: number; y: number } };

const DURATION_MS = 280;
let stop: (() => void) | null = null;
let goal: View | null = null;

/** Where the view is heading, so pressing zoom twice quickly zooms two steps. */
export function targetView(): View {
    const { zoom, camera } = useCanvasStore.getState();
    return goal ?? { zoom, camera };
}

/** Glides the board to a view. Touching or scrolling the board takes over right away. */
export function animateView(next: Partial<View>) {
    const to = { ...targetView(), ...next };
    stop?.();
    const { zoom, camera, boardId } = useCanvasStore.getState();
    const from = { zoom, camera };
    if (from.zoom === to.zoom && from.camera.x === to.camera.x && from.camera.y === to.camera.y) return;
    if (document.hidden || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return void useCanvasStore.setState(to);

    goal = to;
    const middle = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const centerOf = (view: View) => ({ x: (middle.x - view.camera.x) / view.zoom, y: (middle.y - view.camera.y) / view.zoom });
    const [start, end] = [centerOf(from), centerOf(to)];
    const startedAt = performance.now();
    let frame = 0;
    const onInput = (event: Event) => {
        if ((event.target as Element).closest?.('.konvajs-content')) stop?.();
    };
    stop = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('pointerdown', onInput, true);
        window.removeEventListener('wheel', onInput, true);
        stop = null;
        goal = null;
    };
    const step = (now: number) => {
        if (useCanvasStore.getState().boardId !== boardId) return stop?.();
        const time = Math.min(1, Math.max(0, (now - startedAt) / DURATION_MS));
        if (time === 1) {
            useCanvasStore.setState(to);
            return stop?.();
        }
        const eased = 1 - (1 - time) ** 3;
        const zoom = from.zoom * (to.zoom / from.zoom) ** eased;
        const center = { x: start.x + (end.x - start.x) * eased, y: start.y + (end.y - start.y) * eased };
        useCanvasStore.setState({ zoom, camera: { x: middle.x - center.x * zoom, y: middle.y - center.y * zoom } });
        frame = requestAnimationFrame(step);
    };
    window.addEventListener('pointerdown', onInput, true);
    window.addEventListener('wheel', onInput, true);
    frame = requestAnimationFrame(step);
}
