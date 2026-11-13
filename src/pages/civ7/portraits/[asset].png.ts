import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { APIRoute } from 'astro';
import { civ7Profiles, civ7Root } from '../../../lib/civ7';

const directory = join(civ7Root, 'portraits');
export function getStaticPaths() {
  return civ7Profiles.length ? readdirSync(directory).filter(name => name.endsWith('.png'))
    .map(name => ({ params: { asset: name.slice(0, -4) }, props: { name } })) : [];
}
export const GET: APIRoute = ({ props }) => new Response(new Uint8Array(readFileSync(join(directory, props.name))), {
  headers: { 'Content-Type': 'image/png' },
});
