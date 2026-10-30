import test from 'node:test';
import assert from 'node:assert/strict';
import {Window} from 'happy-dom';
import {initializeNativeScale} from '../src/scripts/native-scale.ts';

function setup(t: test.TestContext, supported: boolean) {
  const viewport = new Window({width: 1600, height: 900});
  t.after(() => viewport.happyDOM.abort());
  const root = viewport.document.createElement('div');
  initializeNativeScale(root as unknown as HTMLElement, {
    CSS: {supports: () => supported},
    get innerWidth() {return viewport.innerWidth;},
    get innerHeight() {return viewport.innerHeight;},
    addEventListener: viewport.addEventListener.bind(viewport) as globalThis.Window['addEventListener'],
  });
  return {viewport, root};
}

test('supporting browsers retain CSS scaling on load and resize', t => {
  const {viewport, root} = setup(t, true);
  assert.equal(root.style.getPropertyValue('--native-scale'), '');
  viewport.happyDOM.setViewport({width: 1200, height: 1000});
  viewport.dispatchEvent(new viewport.Event('resize'));
  assert.equal(root.style.getPropertyValue('--native-scale'), '');
});

test('legacy browsers fit both viewport dimensions and recalculate on resize', t => {
  const {viewport, root} = setup(t, false);
  assert.equal(Number(root.style.getPropertyValue('--native-scale')), 880 / 765);
  viewport.happyDOM.setViewport({width: 1200, height: 1000});
  viewport.dispatchEvent(new viewport.Event('resize'));
  assert.equal(Number(root.style.getPropertyValue('--native-scale')), 1180 / 1024);
});
