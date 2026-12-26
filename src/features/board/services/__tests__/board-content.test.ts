import test from 'node:test';
import assert from 'node:assert';
import { cleanLayers, isColor, isThumbnail } from '../board-content.ts';
import { safeUrl } from '../../../../shared/lib/safe-url.ts';

test('links that could run script are removed', () => {
    const [layer] = cleanLayers([{ id: 'a', type: 'text', x: 0, y: 0, link: 'javascript:alert(1)', embedUrl: 'data:text/html,x' }])!;
    assert.strictEqual(layer.link, undefined);
    assert.strictEqual(layer.embedUrl, '');
    assert.strictEqual(safeUrl(' JavaScript:alert(1)'), null);
    assert.strictEqual(safeUrl('example.com/a'), 'https://example.com/a');
});

test('malformed content is refused and duplicate ids are dropped', () => {
    assert.strictEqual(cleanLayers('nope'), null);
    assert.strictEqual(cleanLayers([{ id: 'a' }]), null);
    const ok = { id: 'a', type: 'pen', x: 1, y: 1 };
    assert.strictEqual(cleanLayers([ok, ok])!.length, 1);
});

test('colors and thumbnails are checked', () => {
    assert.ok(isColor('#fff') && isColor('transparent') && !isColor('url(x)'));
    assert.ok(isThumbnail('data:image/png;base64,AAAA') && !isThumbnail('data:image/svg+xml;base64,AAAA'));
});
