/** Older embedded browsers cannot divide CSS lengths to produce a scale number. */
type ScaleViewport = Pick<Window, 'innerWidth' | 'innerHeight' | 'addEventListener'> & {CSS: Pick<typeof CSS, 'supports'>};

export function initializeNativeScale(root: HTMLElement, viewport: ScaleViewport = window) {
  if (viewport.CSS.supports('transform', 'scale(min(calc((100vw - 20px) / 1024px), calc((100dvh - 20px) / 765px)))')) return;

  const updateScale = () => {
    root.style.setProperty('--native-scale', String(Math.min(
      (viewport.innerWidth - 20) / 1024,
      (viewport.innerHeight - 20) / 765,
    )));
  };
  updateScale();
  viewport.addEventListener('resize', updateScale);
}
