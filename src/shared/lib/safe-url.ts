/** Returns the URL if it is safe to open or embed, otherwise null. Blocks javascript:, data: and similar. */
export function safeUrl(value: unknown, protocols: string[] = ['http:', 'https:', 'mailto:']): string | null {
    if (typeof value !== 'string' || !value.trim()) return null;
    const trimmed = value.trim();
    const candidate = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
        const url = new URL(candidate);
        return protocols.includes(url.protocol) ? url.href : null;
    } catch {
        return null;
    }
}
