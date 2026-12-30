// Translated lists and individual portraits can need many files in one viewport.
const maxConcurrentSheets = 3;

/** Limit competing sidebar downloads by sprite URL, since many crops share a sheet. */
export function createPortraitQueue(paused: () => boolean) {
  const waiting = new Map<Element, { src: string; reveal: () => void }>();
  const loading = new Map<string, HTMLImageElement>();
  const ready = new Set<string>();

  function drain() {
    for (const [row, { src, reveal }] of waiting) {
      if (ready.has(src)) {
        waiting.delete(row);
        reveal();
      } else if (!paused() && loading.size < maxConcurrentSheets && !loading.has(src)) {
        // Use one low-priority request per sheet. Mount the SVG crops from
        // the image cache so they don't all start competing requests at once.
        const image = new Image();
        loading.set(src, image);
        image.fetchPriority = 'low';
        image.onload = image.onerror = () => {
          loading.delete(src);
          ready.add(src);
          drain();
        };
        image.src = src;
      }
    }
  }

  return {
    enqueue(row: Element, src: string, reveal: () => void) {
      waiting.set(row, { src, reveal });
      drain();
    },
    remove(row: Element) { waiting.delete(row); },
    resume: drain,
    dispose() {
      waiting.clear();
      for (const image of loading.values()) image.onload = image.onerror = null;
      loading.clear();
    },
  };
}
