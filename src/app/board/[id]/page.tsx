'use client';

import { use, useEffect } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Toolbar from '@/widgets/Toolbar';
import PropertiesPanel from '@/widgets/PropertiesPanel';
import ZoomHUD from '@/widgets/ZoomHUD';
import NavigationHUD from '@/widgets/NavigationHUD';
import LibrarySidebar from '@/widgets/LibrarySidebar';
import CommentSidebar from '@/widgets/CommentSidebar';
import ExportCodeModal from '@/widgets/ExportCodeModal';
import PresentationHUD from '@/features/canvas/components/PresentationHUD';
import { useCanvasStore, type LoadState } from '@/features/canvas/store/useCanvasStore';
import { useBoardPanels } from '@/features/canvas/store/useBoardPanels';
import { useCommentStore } from '@/features/canvas/store/useCommentStore';
import { LoadingScreen } from '@/shared/components/LoadingScreen';
import { Opens } from '@/shared/components/Opens';
import { Button } from '@/shared/components/ui/button';
import { TooltipProvider } from '@/shared/components/ui/tooltip';

const Loading = () => <LoadingScreen label="Opening board…" />;
const Board = dynamic(() => import('@/features/canvas/components/Board'), { ssr: false, loading: Loading });

export default function CanvasPage({ params }: { params: Promise<{ id: string }> }) {
    const { id: boardId } = use(params);
    const { loadFromCloud, setBoardId, leaveBoard, suspendBoard, refreshFromCloud, isPresenting, isReadOnly, loadState } = useCanvasStore();
    const fetchComments = useCommentStore((state) => state.fetchComments);
    const closePanel = useBoardPanels((state) => state.closePanel);

    useEffect(() => {
        setBoardId(boardId);
        loadFromCloud(boardId);
        fetchComments(boardId);
        return () => {
            closePanel();
            leaveBoard();
        };
    }, [boardId, loadFromCloud, setBoardId, leaveBoard, fetchComments, closePanel]);

    useEffect(() => {
        const onVisibility = () => (document.visibilityState === 'hidden' ? suspendBoard() : refreshFromCloud());
        const onOnline = () => void useCanvasStore.getState().saveToCloud(boardId);
        const onUnload = (event: BeforeUnloadEvent) => {
            const { hasUnsavedChanges, saveStatus } = useCanvasStore.getState();
            suspendBoard();
            // Ordinary changes are kept as a draft. Only warn when saving is not working.
            if (hasUnsavedChanges() && saveStatus !== 'unsaved' && saveStatus !== 'saving') event.preventDefault();
        };
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('online', onOnline);
        window.addEventListener('beforeunload', onUnload);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('online', onOnline);
            window.removeEventListener('beforeunload', onUnload);
        };
    }, [boardId, suspendBoard, refreshFromCloud]);

    if (loadState !== 'ready' && loadState !== 'loading') {
        return <Problem state={loadState} boardId={boardId} onRetry={() => loadFromCloud(boardId)} />;
    }

    return (
        <Opens id={boardId}>
        <TooltipProvider delayDuration={300}>
            {/* `isolate` keeps the board's own layers below dialogs and menus. */}
            <main className="relative isolate h-dvh w-screen overflow-hidden overscroll-none">
                {loadState === 'loading' ? <Loading /> : <div className="size-full animate-in fade-in duration-300"><Board /></div>}
                {!isPresenting && loadState === 'ready' && (
                    <>
                        <NavigationHUD />
                        <LibrarySidebar />
                        <CommentSidebar />
                        <ZoomHUD />
                        <div className="pointer-events-none absolute inset-x-1 bottom-2 z-[100] flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)] sm:bottom-3">
                            <PropertiesPanel />
                            <Toolbar />
                        </div>
                    </>
                )}
                {isPresenting && <PresentationHUD />}
                <ExportCodeModal />
            </main>
        </TooltipProvider>
        </Opens>
    );
}

const PROBLEMS: Record<Exclude<LoadState, 'loading' | 'ready'>, { title: string; text: string }> = {
    missing: { title: 'Board not found', text: 'It may have been deleted, or the link is incomplete.' },
    forbidden: { title: 'You do not have access to this board', text: 'Ask its owner to share it with the email address you are signed in with.' },
    'signed-out': { title: 'Sign in to open this board', text: 'This board is only open to people it is shared with.' },
    error: { title: 'The board could not be opened', text: 'Check your connection and try again.' },
};

function Problem({ state, boardId, onRetry }: { state: Exclude<LoadState, 'loading' | 'ready'>; boardId: string; onRetry: () => void }) {
    return (
        <main className="flex h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
            <h1 className="text-xl font-semibold">{PROBLEMS[state].title}</h1>
            <p className="max-w-sm text-sm text-muted-foreground">{PROBLEMS[state].text}</p>
            <div className="mt-4 flex gap-2">
                {state === 'error' && <Button onClick={onRetry}>Try again</Button>}
                {state === 'signed-out' && <Button asChild><Link href={`/auth/signin?callbackUrl=/board/${boardId}`}>Sign in</Link></Button>}
                <Button asChild variant="outline"><Link href="/">Go to home</Link></Button>
            </div>
        </main>
    );
}
