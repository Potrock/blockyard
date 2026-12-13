import type { Client } from '@platform/client';
import { el } from './dom';

const css = `
.by-announcer { position:absolute; left:50%; transform:translateX(-50%); top:92px;
  text-align:center; pointer-events:none; color:#fff; max-width:min(92vw,620px); width:max-content }
.by-announcement {
  border-radius:9px; border:1px solid #edf4ff4a; border-left:6px solid var(--team);
  padding:8px 19px 9px 14px; background:linear-gradient(105deg,#0c1529fa,#1e2943f2);
  box-shadow:0 3px 0 #060f24a3, 0 7px 15px #0c183948; min-width:115px;
  animation:by-call 1.95s ease-out forwards }
.by-announcement strong, .by-announcement span { display:block; white-space:nowrap;
  overflow:hidden; text-overflow:ellipsis }
.by-announcement strong { font:italic 400 clamp(18px,2.1vw,28px)/1.18 var(--pixel);
  text-transform:uppercase; text-shadow:0 2px #070f21 }
.by-announcement span { margin-top:2px; font:600 16px/1.1 var(--sans); color:#e4ebff;
  letter-spacing:.035em }
@keyframes by-call {
  0% { opacity:0; transform:translateY(-8px) scale(.94) }
  9% { opacity:1; transform:translateY(0) scale(1.025) }
  16%,82% { opacity:1; transform:none }
  100% { opacity:0; transform:translateY(-5px) }
}
@media(max-width:640px){.by-announcer{top:70px}}
@media(max-height:580px){
  .by-announcer { top:auto; bottom:max(12px,env(safe-area-inset-bottom)); max-width:min(42vw,410px) }
  .by-announcement { border-left-width:4px; border-radius:7px; padding:5px 12px 6px 8px }
  .by-announcement strong { font-size:clamp(12px,2.35vw,19px) }
  .by-announcement span { font-size:13px; letter-spacing:0 }
}
@media(prefers-reduced-motion:reduce) { .by-announcement { animation:none } }
`;

/** Leave the centre of play clear. Latest call wins during a burst. */
export function announcer(hud: Client['hud'], layer: string) {
  const unstyle = hud.style(css);
  const root = el('.by-announcer');
  root.setAttribute('role', 'status');
  hud.layer(layer).append(root);
  let remaining = 0;
  return {
    show(text: string, sub?: string, color = '#ffd451') {
      const banner = el('.by-announcement', el('strong', text), sub && el('span', sub));
      banner.style.setProperty('--team', color);
      root.replaceChildren(banner);
      remaining = 1.95;
    },
    update(dt: number) {
      if (remaining > 0 && (remaining -= dt) <= 0) root.replaceChildren();
    },
    dispose() {
      root.remove();
      unstyle();
    },
  };
}
