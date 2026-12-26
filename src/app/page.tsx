import { getServerSession } from 'next-auth';
import { authOptions } from '@/features/auth/config';
import HomeView from '@/features/home/HomeView';
import { getLibrary } from '@/features/home/library';
import LandingPage from '@/features/landing/components/LandingPage';

// The landing page for visitors, the library for people who are signed in.
export default async function HomePage() {
    const session = await getServerSession(authOptions);
    if (!session?.user) return <LandingPage />;
    return <HomeView items={await getLibrary(session.user)} />;
}
