'use client';

import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { animateView } from '@/features/canvas/lib/animate-view';
import { ChevronLeft, ChevronRight, X, Play } from 'lucide-react';
import { useEffect, useState, useMemo } from 'react';
import { Button } from '@/shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip';

export default function PresentationHUD() {
    const { isPresenting, setIsPresenting, layers } = useCanvasStore();
    const [currentIndex, setCurrentIndex] = useState(0);

    const frames = useMemo(() => {
        return layers
            .filter(l => l.type === 'frame')
            .sort((a, b) => a.x - b.x); // Sort strictly by X coordinate (left-to-right)
    }, [layers]);

    // Keyboard navigation
    useEffect(() => {
        if (!isPresenting) return;
        
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                setIsPresenting(false);
            } else if (e.key === 'ArrowRight' || e.key === ' ') {
                handleNext();
            } else if (e.key === 'ArrowLeft') {
                handlePrev();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isPresenting, frames, currentIndex]);

    // Auto-focus on current frame
    useEffect(() => {
        if (isPresenting && frames.length > 0) {
            const frame = frames[currentIndex];
            if (frame) {
                // Calculate scale to fit frame in viewport (with 40px padding)
                const padding = 80;
                const scaleX = (window.innerWidth - padding) / (frame.width || 100);
                const scaleY = (window.innerHeight - padding) / (frame.height || 100);
                const newZoom = Math.min(scaleX, scaleY, 2); // Max zoom 2x
                
                // Center camera on frame
                const centerX = frame.x + (frame.width || 0) / 2;
                const centerY = frame.y + (frame.height || 0) / 2;
                
                animateView({
                    zoom: newZoom,
                    camera: { x: -centerX * newZoom + window.innerWidth / 2, y: -centerY * newZoom + window.innerHeight / 2 },
                });
            }
        }
    }, [isPresenting, currentIndex, frames]);

    const handleNext = () => {
        if (frames.length === 0) return;
        setCurrentIndex(prev => Math.min(prev + 1, frames.length - 1));
    };

    const handlePrev = () => {
        if (frames.length === 0) return;
        setCurrentIndex(prev => Math.max(prev - 1, 0));
    };

    if (!isPresenting) return null;

    if (frames.length === 0) {
        return (
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-[200] bg-popover border border-border rounded-2xl shadow-lg flex items-center p-4 animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out">
                <span className="text-foreground font-medium">Presenting shows one frame at a time. Add a frame from More tools first.</span>
                <Button variant="ghost" onClick={() => setIsPresenting(false)} className="ml-4 text-primary hover:bg-primary/10">Exit</Button>
            </div>
        );
    }

    return (
        <TooltipProvider delayDuration={200}>
            <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-[200] bg-popover border border-border rounded-2xl shadow-lg flex items-center p-2 gap-2 animate-in fade-in slide-in-from-bottom-4 duration-300 ease-out">
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={handlePrev}
                            disabled={currentIndex === 0}
                            className="rounded-xl text-foreground hover:text-foreground hover:bg-accent disabled:opacity-30"
                        >
                            <ChevronLeft className="w-6 h-6" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="bg-muted border-border text-foreground">Previous (Left Arrow)</TooltipContent>
                </Tooltip>

                <div className="flex flex-col items-center justify-center px-4 min-w-[120px]">
                    <span className="text-sm font-bold text-foreground tracking-wide">
                        {currentIndex + 1} <span className="text-muted-foreground">/</span> {frames.length}
                    </span>
                    <span className="text-[10px] text-muted-foreground truncate max-w-[100px]">
                        {frames[currentIndex]?.text || 'Frame'}
                    </span>
                </div>

                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={handleNext}
                            disabled={currentIndex === frames.length - 1}
                            className="rounded-xl text-foreground hover:text-foreground hover:bg-accent disabled:opacity-30"
                        >
                            <ChevronRight className="w-6 h-6" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="bg-muted border-border text-foreground">Next (Right Arrow)</TooltipContent>
                </Tooltip>

                <div className="w-px h-8 bg-muted-foreground/40 mx-2" />

                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setIsPresenting(false)}
                            className="rounded-xl text-muted-foreground hover:text-red-400 hover:bg-red-500/10"
                        >
                            <X className="w-5 h-5" />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="bg-muted border-border text-foreground">Exit Presentation (Esc)</TooltipContent>
                </Tooltip>
            </div>
        </TooltipProvider>
    );
}
