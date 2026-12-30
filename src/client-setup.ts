import { restorePage, serialize } from './app/page-data';

// Start Mode awaits this module before hydrating. The shell and landing pages
// already carry their library, including on a cold offline restart.
const element = document.getElementById('page-data')!;
const data = JSON.parse(element.textContent!);
if (data.libraryPath) {
  if (!/^\/page-libraries\/[567]\/[a-f0-9]{16}\.json$/.test(data.libraryPath)) throw new Error('Invalid library URL');
  async function load(url: string) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Library unavailable');
    return restorePage(data, await response.json());
  }
  // During a network interruption the installed shell may have a compatible
  // library. Never use a different generation of this game's data.
  const page = await load(data.libraryPath).catch(() => load('/library.json'));
  element.textContent = serialize(page);
}
