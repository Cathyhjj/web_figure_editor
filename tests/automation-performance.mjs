// npm run test:automation -- --benchmark
// Runs in the integration harness with an isolated Chrome profile and stdio adapter.
import assert from 'node:assert/strict';
import { createDeck } from '../deck.js';

function fixture() {
  const deck = createDeck();
  const pixel = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2nWQAAAAASUVORK5CYII=';
  deck.assets = Array.from({ length: 100 }, (_, i) => ({
    id: 'asset-' + i, name: 'Panel ' + i, mime: 'image/png', width: 1, height: 1, dataUrl: 'data:image/png;base64,' + pixel,
  }));
  deck.slides = Array.from({ length: 40 }, (_, s) => ({
    id: 'slide-' + s, name: 'Slide ' + s, canvas: { width: 1000, height: 750, background: '#ffffff' },
    items: Array.from({ length: 150 }, (_, i) => ({
      id: 'item-' + s + '-' + i, x: 10 + (i % 10) * 98, y: 10 + Math.floor(i / 10) * 48, width: 80, height: 36,
      ...(i % 3 ? { type: 'image', assetId: 'asset-' + (i % 100) } : { type: 'text', text: 'Label ' + i, fontSize: 14 }),
    })),
  }));
  deck.activeSlideId = deck.slides[0].id;
  return deck;
}

const median = numbers => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

export async function benchmark({ rpc, page, sessionId, openTestProject }) {
  const deck = fixture(), slideId = deck.activeSlideId, itemIds = [deck.slides[0].items[0].id];
  const tools = (await rpc('tools/list')).result.tools;
  const hasDetail = Boolean(tools.find(t => t.name === 'figure_get_state').inputSchema.properties.detail);
  await openTestProject(page, deck);
  const samples = new Map();
  const operations = x => [{ op: 'set', slideId, itemIds, properties: { x } }];
  for (let n = -2; n < 11; n++) {
    async function measure(label, name, args = {}) {
      const start = performance.now();
      const { result } = await rpc('tools/call', { name: 'figure_' + name, arguments: args });
      const ms = performance.now() - start;
      if (result.isError) assert.fail(result.content[0].text);
      if (n >= 0) {
        if (!samples.has(label)) samples.set(label, []);
        samples.get(label).push({ ms, bytes: Buffer.byteLength(JSON.stringify(result)) });
      }
      return result.structuredContent;
    }
    await measure('sessions', 'sessions');
    const full = await measure('read full', 'get_state', { sessionId });
    assert.equal(full.slide.items.length, 150);
    const batch = { sessionId, expectedRevision: full.revision, operations: operations(20 + n) };
    await measure('preview batch', 'preview_batch', { ...batch, maxSize: 512 });
    const edited = await measure('edit full', 'batch_edit', batch);
    assert.equal(edited.slide.items[0].x, 20 + n);
    if (hasDetail) {
      const one = await measure('read one', 'get_state', { sessionId, itemIds });
      assert.deepEqual(one.slide.items, [edited.slide.items[0]]);
      const summary = await measure('summary', 'get_state', { sessionId, detail: 'summary' });
      assert.equal(summary.revision, edited.revision);
      const brief = await measure('edit summary', 'batch_edit', {
        sessionId, expectedRevision: edited.revision, operations: operations(40 + n), detail: 'summary',
      });
      assert.deepEqual(brief.changedItemIds, itemIds);
      assert.equal(brief.assets, undefined);
    }
  }
  for (const [label, rows] of samples) {
    console.log(label, { medianMs: +median(rows.map(row => row.ms)).toFixed(2), resultBytes: median(rows.map(row => row.bytes)) });
  }

  // Time just the pointer handler during a real drag, excluding IPC and paint.
  await page.locator('#workspace').focus();
  await page.keyboard.press('Control+a');
  assert.equal(await page.locator('#stage .figure-item.selected').count(), 150);
  const start = await page.locator('#stage [data-item="item-0-1"] .item-hit').boundingBox();
  await page.evaluate(() => {
    const workspace = document.getElementById('workspace'), move = workspace.onpointermove;
    window.dragTimes = [];
    workspace.onpointermove = event => {
      const start = performance.now();
      move.call(workspace, event);
      if (event.buttons) window.dragTimes.push(performance.now() - start);
    };
  });
  await page.mouse.move(start.x + 5, start.y + 5);
  await page.mouse.down();
  await page.mouse.move(start.x + 50, start.y + 30, { steps: 15 });
  await page.mouse.up();
  const times = await page.evaluate(() => window.dragTimes.slice(2));
  assert.ok(times.length >= 5);
  console.log('150-object drag handler', { medianMs: +median(times).toFixed(2), samples: times.length });
}
