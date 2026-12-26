/* eslint-disable @next/next/no-img-element */
'use client';

import { useState } from 'react';
import { useSession } from 'next-auth/react';
import { useCommentStore, CanvasComment } from '@/features/canvas/store/useCommentStore';
import { useCanvasStore } from '@/features/canvas/store/useCanvasStore';
import { Button } from '@/shared/components/ui/button';
import { Reveal } from '@/shared/components/Reveal';
import { animateView } from '@/features/canvas/lib/animate-view';
import { MessageCircle, X, Check, CheckCheck, Send, MapPin } from 'lucide-react';

export default function CommentSidebar() {
    const { comments, isSidebarOpen, setSidebarOpen, activeThreadId, setActiveThreadId, addReply, toggleResolved } = useCommentStore();
    const { zoom, setActiveTool, activeTool } = useCanvasStore();
    const { status } = useSession();

    const [activeTab, setActiveTab] = useState<'Open' | 'Resolved'>('Open');
    const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});

    const openComments = comments.filter((c) => !c.resolved);
    const resolvedComments = comments.filter((c) => c.resolved);
    const displayedComments = activeTab === 'Open' ? openComments : resolvedComments;

    const timeAgo = (dateStr: string) => {
        // eslint-disable-next-line react-hooks/purity
        const diff = Date.now() - new Date(dateStr).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return 'just now';
        if (mins < 60) return `${mins}m ago`;
        const hours = Math.floor(mins / 60);
        if (hours < 24) return `${hours}h ago`;
        const days = Math.floor(hours / 24);
        return `${days}d ago`;
    };

    const panToComment = (comment: CanvasComment) => {
        const screenCenterX = window.innerWidth / 2;
        const screenCenterY = window.innerHeight / 2;
        animateView({ camera: { x: screenCenterX - comment.x * zoom, y: screenCenterY - comment.y * zoom } });
        setActiveThreadId(comment.id);
    };

    const handleReply = async (commentId: string) => {
        const text = replyTexts[commentId]?.trim();
        if (!text) return;
        await addReply(commentId, text);
        setReplyTexts((prev) => ({ ...prev, [commentId]: '' }));
    };

    return (
        <>
            {/* SIDEBAR PANEL */}
            <Reveal
                open={isSidebarOpen}
                from="right"
                className="absolute inset-x-2 top-16 bottom-32 z-[95] flex flex-col overflow-hidden rounded-xl border bg-popover shadow-lg sm:inset-x-auto sm:right-3 sm:bottom-16 sm:w-80"
            >
                {/* Header */}
                <div className="px-4 pt-4 pb-3 border-b border-border flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <MessageCircle className="w-4 h-4 text-primary" />
                        <span className="font-semibold text-foreground text-sm">Comments</span>
                        <span className="text-xs bg-primary/10 text-primary font-bold px-1.5 py-0.5 rounded-md">
                            {openComments.length}
                        </span>
                    </div>
                    <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setSidebarOpen(false)}
                        className="w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent active:scale-90 transition-all"
                    >
                        <X className="w-4 h-4" />
                    </Button>
                </div>

                {status === 'authenticated' && (
                    <div className="px-4 pt-3">
                        <Button variant={activeTool === 'comment' ? 'default' : 'outline'} className="w-full" onClick={() => setActiveTool(activeTool === 'comment' ? 'select' : 'comment')}>
                            {activeTool === 'comment' ? 'Click the board to place it' : 'Add a comment'}
                        </Button>
                    </div>
                )}

                {/* Tabs */}
                <div className="px-4 py-2">
                    <div className="flex bg-muted p-1 rounded-xl border border-border">
                        <button
                            onClick={() => setActiveTab('Open')}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                activeTab === 'Open'
                                    ? 'bg-primary text-primary-foreground shadow-md'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <MessageCircle className="w-3 h-3" />
                            Open ({openComments.length})
                        </button>
                        <button
                            onClick={() => setActiveTab('Resolved')}
                            className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                                activeTab === 'Resolved'
                                    ? 'bg-primary text-primary-foreground'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <CheckCheck className="w-3 h-3" />
                            Resolved ({resolvedComments.length})
                        </button>
                    </div>
                </div>

                {/* Comment Threads List */}
                <div className="flex-1 overflow-y-auto px-4 py-2 space-y-3 scrollbar-thin scrollbar-thumb-slate-800">
                    {displayedComments.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-12 text-muted-foreground text-xs">
                            <MessageCircle className="w-8 h-8 mb-2 opacity-30 text-muted-foreground" />
                            <span>{activeTab === 'Open' ? 'No open comments' : 'No resolved comments'}</span>
                            
                        </div>
                    ) : (
                        displayedComments.map((comment) => (
                            <div
                                key={comment.id}
                                className={`border rounded-xl overflow-hidden transition-all ${
                                    activeThreadId === comment.id
                                        ? 'border-primary shadow-lg shadow-violet-500/5'
                                        : 'border-border hover:border-border'
                                }`}
                            >
                                {/* Comment Header */}
                                <div className="px-3 pt-2.5 pb-1.5 flex items-start justify-between">
                                    <div className="flex items-center gap-1.5">
                                        {comment.author.image ? (
                                            <img src={comment.author.image} alt="" className="w-5 h-5 rounded-full" />
                                        ) : (
                                            <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center text-[11px] text-primary-foreground font-bold">
                                                {(comment.author.name || 'U')[0]}
                                            </div>
                                        )}
                                        <span className="text-xs font-bold text-foreground">{comment.author.name || 'User'}</span>
                                        <span className="text-[11px] text-muted-foreground">{timeAgo(comment.createdAt)}</span>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <button
                                            onClick={() => panToComment(comment)}
                                            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-accent transition-all"
                                            title="Go to comment"
                                        >
                                            <MapPin className="w-3 h-3" />
                                        </button>
                                        <button
                                            onClick={() => toggleResolved(comment.id, !comment.resolved)}
                                            className={`p-1 rounded transition-all ${
                                                comment.resolved
                                                    ? 'text-emerald-400 hover:bg-emerald-600/20'
                                                    : 'text-muted-foreground hover:text-emerald-400 hover:bg-emerald-600/10'
                                            }`}
                                            title={comment.resolved ? 'Unresolve' : 'Resolve'}
                                        >
                                            <Check className="w-3 h-3" />
                                        </button>
                                    </div>
                                </div>

                                {/* Comment Body */}
                                <div className="px-3 pb-2">
                                    <p className="text-sm text-foreground leading-relaxed break-words">{comment.content}</p>
                                </div>

                                {/* Replies */}
                                {comment.replies.length > 0 && (
                                    <div className="px-3 pb-2 space-y-1.5">
                                        {comment.replies.map((reply) => (
                                            <div key={reply.id} className="flex gap-1.5 pl-2 border-l-2 border-primary">
                                                {reply.author.image ? (
                                                    <img src={reply.author.image} alt="" className="w-3.5 h-3.5 rounded-full shrink-0 mt-0.5" />
                                                ) : (
                                                    <div className="w-3.5 h-3.5 rounded-full bg-sky-500 shrink-0 mt-0.5 flex items-center justify-center text-[7px] text-white font-bold">
                                                        {(reply.author.name || 'U')[0]}
                                                    </div>
                                                )}
                                                <div className="flex-1 min-w-0">
                                                    <span className="text-xs font-bold text-foreground">{reply.author.name || 'User'}</span>
                                                    <span className="text-[11px] text-muted-foreground ml-1">{timeAgo(reply.createdAt)}</span>
                                                    <p className="text-xs text-muted-foreground leading-relaxed break-words">{reply.content}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {/* Reply Input */}
                                {!comment.resolved && (
                                    <div className="px-3 py-2 border-t border-border flex items-center gap-1.5">
                                        <input
                                            type="text"
                                            placeholder="Reply..."
                                            value={replyTexts[comment.id] || ''}
                                            onChange={(e) => setReplyTexts((prev) => ({ ...prev, [comment.id]: e.target.value }))}
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    handleReply(comment.id);
                                                }
                                            }}
                                            className="flex-1 bg-muted border border-border rounded-lg px-2.5 py-1 text-xs text-foreground placeholder-muted-foreground focus:outline-none focus:border-primary transition-all font-sans"
                                        />
                                        <button
                                            onClick={() => handleReply(comment.id)}
                                            disabled={!replyTexts[comment.id]?.trim()}
                                            className="p-1 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-30 disabled:cursor-not-allowed transition-all active:scale-90"
                                        >
                                            <Send className="w-3 h-3" />
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </Reveal>
        </>
    );
}
