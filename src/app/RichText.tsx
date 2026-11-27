import { For, Show } from 'solid-js';
import type { Game, Image } from './model';
import { parseRichText, type Inline, type TextBlock } from '../lib/rich-text';
export function GameImage(props: { image: Image; label?: string; class?: string }) {
  return <Show when={props.image.cell} fallback={<img class={props.class} src={props.image.src} alt={props.label ?? ''} width="256" height="256" />}>
    {cell => <svg class={props.class ?? 'inline-icon'} viewBox={`${props.image.x} ${props.image.y} ${cell()} ${cell()}`} role={props.label ? 'img' : undefined} aria-label={props.label} aria-hidden={props.label ? undefined : 'true'}><image href={props.image.src} width={props.image.width} height={props.image.height} /></svg>}
  </Show>;
}
type TextProps = { text: string; icons?: Record<string, Image>; game?: Game };
function InlineText(props: { nodes: Inline[]; icons?: Record<string, Image> }) {
  return <For each={props.nodes}>{node => node.kind === 'break' ? <br /> : node.kind === 'text' ? <span class={[node.bold ? 'strong' : '', node.italic ? 'italic' : ''].join(' ')}>{node.text}</span> : <InlineIcon name={node.name} icons={props.icons} />}</For>;
}
function InlineIcon(props: { name: string; icons?: Record<string, Image> }) {
  const image = () => props.icons?.[props.name.toUpperCase()];
  return <Show when={image()} fallback={<span class="missing-icon" data-missing-icon={props.name} role="img" aria-label={`Missing game icon: ${props.name}`}>[{props.name}]</span>}>{value => <GameImage image={value()} />}</Show>;
}
function Blocks(props: { nodes: TextBlock[]; icons?: Record<string, Image> }) {
  return <For each={props.nodes}>{node => node.kind === 'paragraph' ? <p><InlineText nodes={node.children} icons={props.icons} /></p> : <ul class="text-list"><For each={node.items}>{item => <li><Blocks nodes={item} icons={props.icons} /></li>}</For></ul>}</For>;
}
export function RichTextBlocks(props: TextProps) {
  return <Blocks nodes={parseRichText(props.text, props.game)} icons={props.icons} />;
}
export default function RichText(props: TextProps) {
  const nodes = () => parseRichText(props.text, props.game, false).flatMap(block => block.kind === 'paragraph' ? block.children : []);
  return <InlineText nodes={nodes()} icons={props.icons} />;
}
