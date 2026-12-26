let clientId: string | null = null;

/** Identifies this browser tab, so its own live updates are not echoed back to it. */
export function getClientId(): string {
    return (clientId ??= crypto.randomUUID().replace(/-/g, '').slice(0, 16));
}
