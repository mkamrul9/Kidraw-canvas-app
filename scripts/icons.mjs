// Makes every app icon and the share image from src/app/icon.svg.
import { readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const svg = await readFile('src/app/icon.svg', 'utf8');
const inner = svg.replace(/^<svg[^>]*>|<\/svg>\s*$/g, '');
// Phones cut their own corners out of a full square, and may cut into the outer tenth.
const square = inner.replace(' rx="8"', '');
const [, background, mark] = square.match(/^(.*?<rect[^>]*>)(.*)$/s);
const maskable = `${background}<g transform="translate(16 16) scale(.8) translate(-16 -16)">${mark}</g>`;
const png = (body, size) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32" fill="none">${body}</svg>`)).png().toBuffer();

await writeFile('src/app/apple-icon.png', await png(square, 180));
await writeFile('public/icon-192.png', await png(inner, 192));
await writeFile('public/icon-512.png', await png(inner, 512));
await writeFile('public/icon-maskable-512.png', await png(maskable, 512));

// An .ico file is a small directory followed by ordinary PNG files.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => png(inner, size)));
const header = Buffer.alloc(6 + 16 * sizes.length);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(sizes.length, 4);
let offset = header.length;
images.forEach((image, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(sizes[i], at);
    header.writeUInt8(sizes[i], at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(image.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += image.length;
});
await writeFile('src/app/favicon.ico', Buffer.concat([header, ...images]));

const share = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" fill="none">
<defs><pattern id="dots" width="30" height="30" patternUnits="userSpaceOnUse"><circle cx="15" cy="15" r="1.6" fill="#D5D0E8"/></pattern></defs>
<rect width="1200" height="630" fill="#FBFAFF"/><rect width="1200" height="630" fill="url(#dots)"/>
<svg x="110" y="165" width="300" height="300" viewBox="0 0 32 32">${inner}</svg>
<g font-family="Inter, Segoe UI, Arial, sans-serif"><text x="470" y="318" font-size="132" font-weight="700" letter-spacing="-5" fill="#17132B">Kidraw</text>
<text x="478" y="392" font-size="42" fill="#5B5670">Notes and whiteboards,</text><text x="478" y="446" font-size="42" fill="#5B5670">by hand or by keyboard</text></g></svg>`;
await writeFile('src/app/opengraph-image.png', await sharp(Buffer.from(share)).png({ palette: true }).toBuffer());
await writeFile('src/app/opengraph-image.alt.txt', 'Kidraw: notes and whiteboards, by hand or by keyboard');
