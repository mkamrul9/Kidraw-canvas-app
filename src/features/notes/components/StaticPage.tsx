'use client';

import { memo, useMemo } from 'react';
import { documentHtml } from '../lib/extensions';
import { strokePath } from '../lib/ink';
import type { PageContent, Stroke } from '../types';

export const StrokePath = memo(function StrokePath({ stroke }: { stroke: Stroke }) {
    return <path d={strokePath(stroke)} fill={stroke.color} {...(stroke.tool === 'highlighter' ? { fillOpacity: 0.4, style: { mixBlendMode: 'multiply' } } : {})} />;
});

type Props = { page: PageContent; backgroundUrl?: string };

/** A page as it looks on paper, for thumbnails and printing. */
export const StaticPage = memo(function StaticPage({ page, backgroundUrl }: Props) {
    const html = useMemo(() => documentHtml(page.content), [page.content]);
    return (
        <div className="note-page" data-paper={page.paper} data-background={backgroundUrl ? '' : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {backgroundUrl && <img src={backgroundUrl} alt="" className="block w-full" />}
            <div className="note-text relative" dangerouslySetInnerHTML={{ __html: html }} />
            <svg className="note-ink pointer-events-none">{page.strokes.map((stroke) => <StrokePath key={stroke.id} stroke={stroke} />)}</svg>
        </div>
    );
});
