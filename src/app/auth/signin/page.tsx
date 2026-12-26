import type { Metadata } from 'next';
import Link from 'next/link';
import SignInButtons from '@/features/auth/SignInButtons';
import KidrawLogo from '@/shared/components/KidrawLogo';

export const metadata: Metadata = { title: 'Sign in – Kidraw' };

const ERRORS: Record<string, string> = {
    OAuthAccountNotLinked: 'This email address already has an account with the other sign-in option. Please use that one.',
    AccessDenied: 'Sign-in was cancelled.',
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string | string[]; error?: string | string[] }> }) {
    const { callbackUrl, error } = await searchParams;
    return (
        <main className="flex min-h-dvh flex-col items-center justify-center p-6">
            <div className="w-full max-w-sm">
                <Link href="/" aria-label="Kidraw home" className="flex justify-center"><KidrawLogo iconSize={24} textClassName="text-2xl font-bold tracking-tight" /></Link>
                <h1 className="mt-8 mb-6 text-center text-lg font-medium">Sign in or create an account</h1>
                {typeof error === 'string' && <p role="alert" className="mb-4 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{ERRORS[error] ?? 'Sign-in did not work. Please try again.'}</p>}
                {/* NextAuth only follows callback addresses on this site. */}
                <SignInButtons callbackUrl={typeof callbackUrl === 'string' ? callbackUrl : '/'} />
                <p className="mt-6 text-center text-xs text-muted-foreground">
                    By signing in you agree to the <Link href="/info/terms-of-service" className="underline">terms</Link> and <Link href="/info/privacy-policy" className="underline">privacy policy</Link>.
                </p>
            </div>
        </main>
    );
}
