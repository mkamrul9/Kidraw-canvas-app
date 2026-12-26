import Link from 'next/link';
import { Button } from '@/shared/components/ui/button';

export default function NotFound() {
    return (
        <main className="flex min-h-dvh flex-col items-center justify-center gap-2 p-6 text-center">
            <h1 className="text-xl font-semibold">Page not found</h1>
            <p className="text-sm text-muted-foreground">The address may be wrong, or the page was removed.</p>
            <Button asChild className="mt-4"><Link href="/">Go to home</Link></Button>
        </main>
    );
}
