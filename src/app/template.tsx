import { ViewTransition, type ReactNode } from 'react';

/** Fades between pages. Cards on the home page also grow into what they open, see Opens.tsx. */
export default function PageTransition({ children }: { children: ReactNode }) {
    return <ViewTransition enter="page" exit="page" default="none">{children}</ViewTransition>;
}
