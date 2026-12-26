import { ViewTransition, type ReactNode } from 'react';

/** Wrap a card's picture and the screen it opens with the same id, and one grows into the other. */
export function Opens({ id, children }: { id: string; children: ReactNode }) {
    return <ViewTransition name={`open-${id}`} share="open" default="none">{children}</ViewTransition>;
}
