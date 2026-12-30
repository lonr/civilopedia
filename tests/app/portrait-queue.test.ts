import assert from 'node:assert/strict';
import test from 'node:test';
import { createPortraitQueue } from '../../src/app/portrait-queue.ts';

test('sidebar artwork shares sheets, drops scrolled rows and resumes after errors', t => {
  const requests: HTMLImageElement[] = [];
  class TestImage {
    constructor() { requests.push(this as unknown as HTMLImageElement); }
  }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  Object.defineProperty(globalThis, 'Image', { configurable: true, value: TestImage });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'Image', previous);
    else Reflect.deleteProperty(globalThis, 'Image');
  });

  let busy = false;
  const queue = createPortraitQueue(() => busy);
  const revealed: string[] = [];
  function watch(name: string, src = name) {
    const row = {} as Element;
    queue.enqueue(row, src, () => revealed.push(name));
    return row;
  }
  watch('America', 'shared');
  watch('Norway', 'shared');
  watch('Australia');
  watch('Aztec');
  const distant = watch('offscreen');
  watch('Babylon');
  assert.deepEqual(requests.map(image => image.src), ['shared', 'Australia', 'Aztec']);
  assert.ok(requests.every(image => image.fetchPriority === 'low'));
  queue.remove(distant);
  busy = true;
  requests[0].onload!(new Event('load'));
  assert.deepEqual(revealed, ['America', 'Norway']);
  assert.equal(requests.length, 3);
  busy = false;
  queue.resume();
  assert.equal(requests[3].src, 'Babylon');
  watch('Byzantium');
  requests[1].onerror!(new Event('error'));
  assert.equal(requests[4].src, 'Byzantium');
  queue.dispose();
  assert.equal(requests[4].onload, null);
  assert.equal(requests[4].onerror, null);
});
