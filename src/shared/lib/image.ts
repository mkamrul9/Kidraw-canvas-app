function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('This image could not be read.'));
        image.src = src;
    });
}

/**
 * Reads an image file and shrinks it, because a phone photo is easily 10 MB while a board
 * must stay below 4 MB in total. Keeps transparency where the browser can encode WebP.
 */
export async function readImageFile(file: File, maxSide = 1600): Promise<{ src: string; width: number; height: number }> {
    const url = URL.createObjectURL(file);
    try {
        const image = await loadImage(url);
        const naturalWidth = image.naturalWidth || 800;
        const naturalHeight = image.naturalHeight || 600;
        const scale = Math.min(1, maxSide / Math.max(naturalWidth, naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(naturalHeight * scale));
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let src = canvas.toDataURL('image/webp', 0.85);
        if (!src.startsWith('data:image/webp') && src.length > 500_000) {
            // This browser cannot write WebP, and PNG is too heavy for photos.
            context.globalCompositeOperation = 'destination-over';
            context.fillStyle = '#ffffff';
            context.fillRect(0, 0, canvas.width, canvas.height);
            src = canvas.toDataURL('image/jpeg', 0.85);
        }
        return { src, width: canvas.width, height: canvas.height };
    } finally {
        URL.revokeObjectURL(url);
    }
}
