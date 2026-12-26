'use client';

import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { Eye, Lock, MessageCircle, Play, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { useBoardPanels } from '@/features/canvas/store/useBoardPanels';
import { animateView } from '@/features/canvas/lib/animate-view';
import { useCommentStore } from '@/features/canvas/store/useCommentStore';
import { usePresenceStore, type PresenceUser } from '@/features/canvas/store/usePresenceStore';
import KidrawLogo from '@/shared/components/KidrawLogo';
import { ToolButton } from '@/shared/components/ToolButton';
import { Avatar, AvatarFallback, AvatarImage } from '@/shared/components/ui/avatar';
import { Button } from '@/shared/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/components/ui/tooltip';
import ActionToolbar, { BoardSaveStatus } from './ActionToolbar';

const MAX_AVATARS = 4;

/** Board name and menu on the left; people, comments, presenting and sharing on the right. */
export default function NavigationHUD() {
    const { data: session, status } = useSession();
    const { boardTitle, setBoardTitle, boardId, isReadOnly, isLocked, toggleLock, permissionRole, setIsPresenting } = useCanvasStore();
    const openPanel = useBoardPanels((state) => state.openPanel);
    const { comments, isSidebarOpen, setSidebarOpen } = useCommentStore();
    const openComments = comments.filter((comment) => !comment.resolved).length;

    const saveTitle = async (input: HTMLInputElement) => {
        const title = input.value.trim();
        const before = input.dataset.before ?? '';
        if (!title) return setBoardTitle(before);
        if (title === before) return;
        const response = await fetch(`/api/board/${boardId}/title`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title }),
        }).catch(() => null);
        if (!response?.ok) {
            setBoardTitle(before);
            toast.error('The name could not be changed.');
        }
    };

    return (
        <header className="pointer-events-none absolute animate-in fade-in slide-in-from-top-4 duration-300 ease-out inset-x-2 top-2 z-[100] flex items-start justify-between gap-2 sm:inset-x-3 sm:top-3">
            <div className="pointer-events-auto flex min-w-0 items-center gap-1 rounded-xl border bg-popover p-1 shadow-sm">
                <Link href="/" aria-label="All boards and notebooks" title="All boards and notebooks" className="rounded-lg p-0.5 hover:bg-accent">
                    <KidrawLogo showText={false} />
                </Link>
                <ActionToolbar />
                <input
                    aria-label="Board name"
                    value={boardTitle}
                    readOnly={isReadOnly}
                    maxLength={200}
                    onChange={(event) => setBoardTitle(event.target.value)}
                    onFocus={(event) => { event.target.dataset.before = event.target.value; }}
                    onBlur={(event) => saveTitle(event.target)}
                    onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                    className="h-8 w-24 min-w-0 truncate rounded-md bg-transparent px-2 text-sm font-medium outline-none hover:bg-accent focus:bg-accent focus:ring-2 focus:ring-ring sm:w-44"
                />
                <div className="flex items-center gap-2 pr-2">
                    <BoardSaveStatus />
                    {isReadOnly && <span className="flex items-center gap-1 text-xs text-muted-foreground"><Eye className="size-3.5" /> View only</span>}
                    {isLocked && !isReadOnly && (
                        <Button size="xs" variant="secondary" onClick={toggleLock}><Lock /> Unlock</Button>
                    )}
                </div>
            </div>

            <div className="pointer-events-auto flex shrink-0 items-center gap-1 rounded-xl border bg-popover p-1 shadow-sm">
                <People />
                <ToolButton
                    size="sm"
                    tooltipSide="bottom"
                    label={openComments ? `Comments (${openComments} open)` : 'Comments'}
                    onClick={() => setSidebarOpen(!isSidebarOpen)}
                    className={isSidebarOpen ? 'bg-accent text-foreground' : ''}
                    icon={
                        <span className="relative">
                            <MessageCircle />
                            {openComments > 0 && <span className="absolute -top-1 -right-1 size-2 rounded-full bg-primary ring-2 ring-popover" />}
                        </span>
                    }
                />
                <ToolButton size="sm" tooltipSide="bottom" icon={<Play />} label="Present" onClick={() => setIsPresenting(true)} />
                {permissionRole === 'owner' && !isReadOnly && (
                    <Button onClick={() => openPanel('share')} aria-label="Share"><Share2 /> <span className="hidden sm:inline">Share</span></Button>
                )}
                {status === 'unauthenticated' && !session && (
                    <Button asChild><Link href={`/auth/signin?callbackUrl=/board/${boardId}`}>Sign in</Link></Button>
                )}
            </div>
        </header>
    );
}

function People() {
    const others = Object.values(usePresenceStore((state) => state.others));
    const { followedUserId, setFollowedUserId, zoom } = useCanvasStore();
    if (!others.length) return null;

    const follow = (user: PresenceUser) => {
        if (followedUserId === user.userId) return setFollowedUserId(null);
        setFollowedUserId(user.userId);
        if (user.hasCursor) animateView({ camera: { x: window.innerWidth / 2 - user.x * zoom, y: window.innerHeight / 2 - user.y * zoom } });
    };

    return (
        <div className="flex items-center -space-x-1.5 px-1">
            {others.slice(0, MAX_AVATARS).map((user) => {
                const isFollowing = followedUserId === user.userId;
                return (
                    <Tooltip key={user.userId}>
                        <TooltipTrigger asChild>
                            <button type="button" aria-pressed={isFollowing} aria-label={isFollowing ? `Stop following ${user.name}` : `Follow ${user.name}`} onClick={() => follow(user)}
                                className="rounded-full ring-2 ring-popover transition-transform hover:z-10 hover:scale-110 [&:nth-child(n+3)]:hidden sm:[&:nth-child(n+3)]:block"
                                style={isFollowing ? { boxShadow: `0 0 0 3px ${user.color}` } : undefined}>
                                <Avatar className="size-7">
                                    <AvatarImage src={user.image || ''} />
                                    <AvatarFallback style={{ backgroundColor: user.color }} className="text-xs font-semibold text-white">{user.name?.charAt(0) || 'G'}</AvatarFallback>
                                </Avatar>
                            </button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom" sideOffset={6}>{isFollowing ? `Following ${user.name}. Click to stop.` : `${user.name || 'Guest'}. Click to follow.`}</TooltipContent>
                    </Tooltip>
                );
            })}
            {others.length > MAX_AVATARS && (
                <span className="z-10 hidden size-7 items-center justify-center rounded-full bg-muted text-xs font-medium ring-2 ring-popover sm:flex" title={others.slice(MAX_AVATARS).map((user) => user.name).join(', ')}>
                    +{others.length - MAX_AVATARS}
                </span>
            )}
        </div>
    );
}
