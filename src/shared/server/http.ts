import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/features/auth/config';

export class HttpError extends Error {
    constructor(public status: number, message: string) {
        super(message);
    }
}

export async function requireUser() {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) throw new HttpError(401, 'Please sign in again.');
    return session.user;
}

/** Parses a JSON object body, refusing anything larger than `maxBytes`. */
export async function readJson(request: Request, maxBytes = 100_000): Promise<Record<string, unknown>> {
    const declared = Number(request.headers.get('content-length') ?? 0);
    if (declared > maxBytes) throw new HttpError(413, 'This is too large to save.');
    const text = await request.text();
    if (text.length > maxBytes) throw new HttpError(413, 'This is too large to save.');
    let body: unknown;
    try {
        body = JSON.parse(text);
    } catch {
        throw new HttpError(400, 'Invalid JSON');
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Invalid request body');
    return body as Record<string, unknown>;
}

/** Wraps a route handler so expected failures become clean JSON and unexpected ones a logged 500. */
export function handle<A extends unknown[]>(name: string, handler: (...args: A) => Promise<Response>) {
    return async (...args: A): Promise<Response> => {
        try {
            return await handler(...args);
        } catch (error) {
            if (error instanceof HttpError) {
                return NextResponse.json({ error: error.message }, { status: error.status });
            }
            console.error(`[${name}]`, error);
            return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
        }
    };
}
