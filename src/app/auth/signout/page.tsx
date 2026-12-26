'use client';

import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { Button } from '@/shared/components/ui/button';

export default function SignOutPage() {
    return (
        <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6 text-center">
            <h1 className="text-xl font-semibold">Sign out of Kidraw?</h1>
            <div className="flex gap-2">
                <Button asChild variant="outline"><Link href="/">Cancel</Link></Button>
                <Button onClick={() => signOut({ callbackUrl: '/' })}>Sign out</Button>
            </div>
        </main>
    );
}
