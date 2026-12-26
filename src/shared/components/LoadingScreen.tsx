import { KidrawMark } from './KidrawLogo';

/** Fills the window while an editor opens. Appears after a moment, so quick loads do not flash. */
export function LoadingScreen({ label }: { label: string }) {
    return (
        <div role="status" className="flex h-dvh flex-col items-center justify-center gap-4 text-sm text-muted-foreground">
            <div className="flex animate-in flex-col items-center gap-4 delay-150 duration-300 fade-in fill-mode-backwards">
                <KidrawMark size={48} drawing />
                {label}
            </div>
        </div>
    );
}
