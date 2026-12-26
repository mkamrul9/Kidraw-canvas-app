/** Imported PDF pages are stored as JPEG, PNG or WebP data URLs. */
export const isPageImage = (value: unknown): value is string =>
    typeof value === 'string' && value.length < 2_900_000 && /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(value);
