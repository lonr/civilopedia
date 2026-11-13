import { For } from 'solid-js';
import type { Image } from './model';
export function GameImage(props: { image: Image; label?: string; class?: string }) {
  return props.image.cell ? <svg class={props.class ?? 'inline-icon'} viewBox={`${props.image.x} ${props.image.y} ${props.image.cell} ${props.image.cell}`} role={props.label ? 'img' : undefined} aria-label={props.label} aria-hidden={props.label ? undefined : 'true'}><image href={props.image.src} width={props.image.width} height={props.image.height} /></svg> : <img class={props.class} src={props.image.src} alt={props.label ?? ''} width="256" height="256" />;
}
export default function RichText(props: { text: string; icons?: Record<string, Image> }) {
  const tokens = () => {
    let bold = false, italic = false;
    return props.text.split(/(\[[^\]]*\])/g).map(part => {
      const tag = part.toLowerCase();
      if (['[b]', '[/b]', '[i]', '[/i]'].includes(tag)) { if (tag.includes('b')) bold = tag === '[b]'; else italic = tag === '[i]'; return { text: '', bold, italic }; }
      if (/^\[(?:newline|n|br|li|bullet)\]$/i.test(part)) return { text: '', break: true, bullet: /^\[(?:li|bullet)\]$/i.test(part), bold, italic };
      const icon = /^\[(ICON_[\w]+|icon:[\w]+)\]$/i.exec(part)?.[1];
      if (icon) return { text: '', image: props.icons?.[icon.toUpperCase()], glyph: icon.includes('GOLD') || icon.toLowerCase().includes('gold') ? '●' : icon.toLowerCase().includes('production') ? '⚒' : '◆', bold, italic };
      if (/^\[(?:\/?(?:color|link|tip|u|list|blist)(?::[^\]]*)?|COLOR[^\]]*|ENDCOLOR|ENDLINK)\]$/i.test(part)) return { text: '', bold, italic };
      return { text: part, bold, italic };
    });
  };
  return <For each={tokens()}>{token => token.break ? <><br />{token.bullet ? '• ' : ''}</> : token.image ? <GameImage image={token.image} /> : token.glyph ? <span class="glyph" aria-hidden="true">{token.glyph}</span> : <span class={[token.bold ? 'strong' : '', token.italic ? 'italic' : ''].join(' ')}>{token.text}</span>}</For>;
}
