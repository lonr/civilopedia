import { For, Show, untrack } from 'solid-js';
import type { Game, Image } from './model';
import type { IconLabel } from './article-icon-label';
import { parseRichText, type Inline, type TextBlock } from '../lib/rich-text';
export function GameImage(props: { image: Image; label?: string; class?: string; priority?: boolean }) {
  // Reuse a loaded sheet across crops. A different sheet needs a fresh SVG
  // so the new crop can never paint over the previous bitmap while loading.
  return <Show keyed when={props.image.cell ? props.image.src : undefined} fallback={<img class={props.class} src={props.image.src} alt={props.label ?? ''} width="256" height="256" fetchpriority={props.priority ? 'high' : undefined} loading={props.priority ? undefined : 'lazy'} decoding={props.priority ? 'sync' : 'async'} />}>
    {src => <svg class={props.class ?? 'inline-icon'} viewBox={`${props.image.x} ${props.image.y} ${props.image.cell} ${props.image.cell}`} role={props.label ? 'img' : undefined} aria-label={props.label} aria-hidden={props.label ? undefined : 'true'}><image href={src} width={props.image.width} height={props.image.height} /></svg>}
  </Show>;
}
type TextProps = { text: string; icons?: Record<string, Image>; game?: Game };
type IconProps = { icons?: Record<string, Image>; labelIcon?: IconLabel };
function InlineText(props: IconProps & { nodes: Inline[] }) {
  // Parsed icon tokens are fully identified by name, even when the adjacent
  // text (for example, a production cost) changes.
  return <For each={props.nodes} keyed={node => node.kind === 'icon' ? 'icon:' + node.name : node.kind}>{(read, index) => {
    const node = untrack(read);
    if (node.kind === 'break') return <br />;
    if (node.kind === 'text') {
      const text = read as () => Extract<Inline, { kind: 'text' }>;
      return <span class={[text().bold ? 'strong' : '', text().italic ? 'italic' : ''].join(' ')}>{text().text}</span>;
    }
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
