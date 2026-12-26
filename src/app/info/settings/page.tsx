import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/features/auth/config';
import SettingsForm from '@/features/user/components/SettingsForm';
import AppHeader from '@/shared/components/AppHeader';
import prisma from '@/shared/lib/prisma';

export const metadata: Metadata = { title: 'Settings – Kidraw' };

export default async function SettingsPage() {
    const session = await getServerSession(authOptions);
    if (!session?.user) redirect('/auth/signin?callbackUrl=/info/settings');
    const accounts = await prisma.account.findMany({ where: { userId: session.user.id }, select: { provider: true } });
    return (
        <div className="min-h-dvh">
            <AppHeader />
            <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
                <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
                <SettingsForm name={session.user.name ?? ''} email={session.user.email ?? ''} providers={accounts.map((account) => account.provider)} />
            </main>
        </div>
    );
}
