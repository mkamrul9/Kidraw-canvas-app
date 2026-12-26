import { NextResponse } from 'next/server';
import prisma from '@/shared/lib/prisma';

export const dynamic = 'force-dynamic';

// For uptime checks and load balancers.
export async function GET() {
    try {
        await prisma.$queryRaw`SELECT 1`;
        return NextResponse.json({ status: 'ok' });
    } catch {
        return NextResponse.json({ status: 'unavailable' }, { status: 503 });
    }
}
