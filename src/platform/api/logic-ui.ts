import type { CounterPanel } from './logic';
import type { WidgetDefinition } from './types';

/** The authoring preview and live game use the same markup. Creator text is
 * bound as widget data, never interpolated into HTML or a style sheet. */
export function counterWidget(panel: CounterPanel): WidgetDefinition {
  const progress =
    panel.style === 'value'
      ? ''
      : panel.style === 'meter'
        ? '<div class="meter"><i style="--w:{{fill}}%"></i></div>'
        : '<div class="ticks"><i data-each="ticks" class="{{state}}"></i></div>';
  return {
    at: panel.at,
    html: `<div class="counter" style="--color:{{color}}"><div class="line"><i></i><span>{{title}}</span><b>{{value}}</b>${panel.style === 'value' ? '' : '<small> / {{goal}}</small>'}</div>${progress}</div>`,
    css: `
      .counter{min-width:140px;max-width:240px;background:#10182aec;color:#f8faff;border:1px solid #ffffff2e;border-radius:12px;
        padding:11px 14px;margin:4px;box-shadow:0 3px 0 #0b132a60;font:700 14px/1.15 system-ui,sans-serif}
      .line,.ticks{display:flex;align-items:center;gap:6px}
      .line i{width:10px;height:10px;border-radius:3px;background:var(--color);transform:rotate(45deg);margin-right:3px;flex:none}
      .line span{margin-right:auto;overflow-wrap:anywhere}
      .line b{font-size:18px;font-variant-numeric:tabular-nums;color:var(--color)}
      .line small{color:#bec6d5;font-size:12px;white-space:nowrap}
      .ticks,.meter{height:7px;margin-top:8px;gap:3px}
      .ticks i,.meter{background:#fff2;border-radius:3px}
      .ticks i{height:100%;flex:1}
      .ticks .lit,.meter i{background:var(--color)}
      .meter i{display:block;width:var(--w);height:100%;border-radius:3px}
      @media(max-width:640px){.counter{min-width:94px;max-width:154px;padding:6px 8px;font-size:11px}.line b{font-size:14px}.ticks,.meter{height:5px;margin-top:5px}}
    `,
  };
}
export function counterData(panel: CounterPanel, value: number) {
  return {
    title: panel.title,
    color: panel.color,
    value,
    goal: panel.goal,
    fill: Math.max(0, Math.min(100, Math.round((100 * value) / panel.goal))),
    ...(panel.style === 'ticks' ? { ticks: Array.from({ length: panel.goal }, (_, i) => ({ state: i < value ? 'lit' : '' })) } : {}),
  };
}

export const choiceWidget: WidgetDefinition = {
  at: 'center',
  modal: true,
  layout: 'dialogue',
  html: `<div class="dialogue"><div class="speaker"><i></i>{{title}}</div><p>{{text}}</p>
    <div class="buttons"><button data-action="yes" data-value="{{id}}">{{yes}}</button>
    <button data-action="no" data-value="{{id}}">{{no}}</button></div></div>`,
  css: `
    .dialogue{box-sizing:border-box;width:min(438px,88vw);max-width:100%;background:#10182bf7;color:#fff;border:1px solid #61718a;border-radius:18px;
      padding:22px;box-shadow:inset 0 2px 0 #ffffff12;font:600 17px/1.42 system-ui,sans-serif;text-align:left;overflow-wrap:anywhere}
    .speaker{display:flex;align-items:center;gap:10px;color:#ffc765;font-size:16px;font-weight:800}
    .speaker i{width:13px;height:13px;background:#ffc765;transform:rotate(45deg);border:2px solid #fff1c9;border-radius:4px}
    .dialogue p{margin:13px 0 22px}
    .buttons{display:flex;gap:9px}
    .buttons button{flex:1;min-width:0;min-height:44px;background:#ffc35b;color:#251605;border:1px solid #ffdc7a;border-radius:11px;padding:12px 14px;font:800 15px/1.24 system-ui,sans-serif;overflow-wrap:anywhere}
    .buttons button+button{background:#293549;color:#fff;border-color:#47566b}
    .buttons button:hover{filter:brightness(1.13)}
    @media(max-height:480px),(max-width:520px){.dialogue{padding:16px;font-size:14px}.dialogue p{margin:8px 0 12px}.buttons button{padding:9px;font-size:14px}}
    @media(min-width:701px) and (max-width:980px){.dialogue{width:46vw}}
  `,
};
