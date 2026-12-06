import { For, Show } from 'solid-js';
import type { Game, Image } from './model';
import type { IconLabel } from './article-icon-label';
import { parseRichText, type Inline, type TextBlock } from '../lib/rich-text';
export function GameImage(props: { image: Image; label?: string; class?: string; priority?: boolean }) {
  return <Show when={props.image.cell} fallback={<img class={props.class} src={props.image.src} alt={props.label ?? ''} width="256" height="256" fetchpriority={props.priority ? 'high' : undefined} loading={props.priority ? undefined : 'lazy'} decoding={props.priority ? 'sync' : 'async'} />}>
    {cell => <svg class={props.class ?? 'inline-icon'} viewBox={`${props.image.x} ${props.image.y} ${cell()} ${cell()}`} role={props.label ? 'img' : undefined} aria-label={props.label} aria-hidden={props.label ? undefined : 'true'}><image href={props.image.src} width={props.image.width} height={props.image.height} /></svg>}
  </Show>;
}
type TextProps = { text: string; icons?: Record<string, Image>; game?: Game };
type IconProps = { icons?: Record<string, Image>; labelIcon?: IconLabel };
function InlineText(props: IconProps & { nodes: Inline[] }) {
  return <For each={props.nodes}>{(node, index) => {
    if (node.kind === 'break') return <br />;
    if (node.kind === 'text') return <span class={[node.bold ? 'strong' : '', node.italic ? 'italic' : ''].join(' ')}>{node.text}</span>;
    const token = node.name.toUpperCase();
    const label = () => {
      const previous = props.nodes[index() - 1];
      return props.labelIcon?.(token, previous?.kind === 'text' ? previous.text : '');
    };
    return <InlineIcon name={node.name} image={props.icons?.[token]} label={label()} />;
  }}</For>;
}
function InlineIcon(props: { name: string; image?: Image; label?: string }) {
  return <Show when={props.image} fallback={<span class="missing-icon" data-missing-icon={props.name} role="img" aria-label={props.label ?? `Missing game icon: ${props.name}`}>[{props.name}]</span>}>
    {image => <GameImage image={image()} label={props.label} />}
  </Show>;
}
function Blocks(props: IconProps & { nodes: TextBlock[] }) {
  return <For each={props.nodes}>{node => node.kind === 'paragraph'
    ? <p><InlineText nodes={node.children} icons={props.icons} labelIcon={props.labelIcon} /></p>
    : <ul class="text-list"><For each={node.items}>{item => <li><Blocks nodes={item} icons={props.icons} labelIcon={props.labelIcon} /></li>}</For></ul>}</For>;
}
export function RichTextBlocks(props: TextProps & Pick<IconProps, 'labelIcon'>) {
  return <Blocks nodes={parseRichText(props.text, props.game)} icons={props.icons} labelIcon={props.labelIcon} />;
}
export default function RichText(props: TextProps) {
  const nodes = () => parseRichText(props.text, props.game, false).flatMap(block => block.kind === 'paragraph' ? block.children : []);
  return <InlineText nodes={nodes()} icons={props.icons} />;
}
