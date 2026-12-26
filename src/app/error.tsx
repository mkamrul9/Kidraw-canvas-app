'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Button } from '@/shared/components/ui/button';

export default function ErrorPage({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
    useEffect(() => console.error(error), [error]);
    return (
        <main className="flex min-h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
            <h1 className="text-xl font-semibold">Something went wrong</h1>
            <p className="max-w-sm text-sm text-muted-foreground">Your saved work is safe. Try again, or go back to the home page.</p>
            {error.digest && <p className="text-xs text-muted-foreground">Error code {error.digest}</p>}
            <div className="mt-4 flex gap-2">
                <Button onClick={() => unstable_retry()}>Try again</Button>
                <Button asChild variant="outline"><Link href="/">Go to home</Link></Button>
            </div>
        </main>
    );
}
