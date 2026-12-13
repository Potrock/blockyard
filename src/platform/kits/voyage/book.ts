import type { GameContext, Player, Vec3 } from '@platform';
import { seaMarks, shipColours, type Sail, type SeaChart } from '@platform/art';
import { fishPrice, keelCost, sailCost, type Sailor, type Site } from './crew';

const panel = `
.card{color:#f5f4de;background:linear-gradient(135deg,#123d50,#092434);font:500 14px/1.45 var(--sans);border:1px solid #8bcacb68;
  border-radius:17px;padding:20px;box-shadow:0 20px 48px #04151c66;max-height:85vh;overflow:auto}
.card,.card *{box-sizing:border-box}.card section{min-width:0}
header,nav,footer,.row,.goods,.money{display:flex;align-items:center;gap:10px}header,footer,.goods,.row{justify-content:space-between}
header{margin:0 0 17px}.money{color:#ffe59e;font-weight:750;white-space:nowrap}.money i{height:14px;width:14px;border-radius:100%;
  border:2px solid #ffe4a2;box-shadow:inset 0 -3px #f18630;background:#edab3b}
h2,h3,p{margin:0}h2{font:700 29px/1.15 var(--pixel);letter-spacing:0.35px}h3{font-size:15px;color:#ffdc8b}
p{color:#bbd5d8}b{font-weight:700}small{font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#99c2c8;font-weight:730}
button{color:#effbf4;background:#ffffff0c;border:1px solid #8ad6e633;border-radius:9px;padding:9px 14px;cursor:pointer;font:650 14px/1.3 var(--sans)}
button:focus-visible,button:hover{border-color:#fff5ae;background-color:#236578;outline:none}
button.primary,.active{background:#ffcf68;color:#132e3e;border-color:#ffdc8e}
button.primary:hover,.active:hover{background:#ffe29c}
button:disabled{opacity:.55;pointer-events:none}
button.dismiss{border-radius:50%;width:34px;height:34px;padding:0;font-size:22px;line-height:1;color:#cee8ed}
.note{background:#82d3e112;padding:12px 14px;border:1px solid #a2dae620;border-radius:10px;margin-bottom:14px}
footer{border-top:1px solid #88b8c43d;padding-top:13px;margin-top:16px;flex-wrap:wrap;font-size:12px;color:#b5d9da}
@media(max-width:560px),(max-height:470px){.card{padding:14px;max-height:89vh;font-size:13px}h2{font-size:24px}header{margin-bottom:12px}button{font-size:13px;padding:9px 10px}footer{gap:7px}}
`;

const journal = `
<div class="card log">
  <header><div><small>{{place}} · {{status}}</small><h2>{{title}}</h2></div>
    <div class="money"><i></i>{{coins}} <button class="dismiss" data-action="close" aria-label="Close">×</button></div>
  </header>
  <div class="note" data-if="message"><h3>{{speaker}}</h3><p>{{message}}</p></div>
  <section data-if="chart" class="columns">
    <div class="chart">
      <div class="rose"><b>N</b><i></i></div>
      <i data-each="marks" class="mark {{kind}}" style="--x:{{x}}%;--z:{{z}}%"></i>
      <button data-each="stops" class="stop {{state}}" data-action="pin" data-value="{{id}}" style="--x:{{x}}%;--z:{{z}}%;--w:{{w}}%;--c:{{color}}">{{number}}</button>
      <i data-each="people" class="person {{who}}" style="--x:{{x}}%;--z:{{z}}%"></i>
      <span class="legend"><i></i> You <i class="mate"></i> Crew <i class="salvage"></i> Supplies <i data-if="currents" class="eddy"></i><span data-if="currents">Current</span></span>
    </div>
    <div class="list"><div class="row"><small>Plot course</small><small>Distance</small></div>
      <button data-each="stops" class="dest {{state}}" data-action="pin" data-value="{{id}}">
        <span>{{number}}</span><div><b>{{name}}</b><p>{{task}}</p></div><i>{{distance}}</i>
      </button>
    </div>
  </section>
  <section data-if="shop">
    <div class="row"><h3>Sailcloth</h3><p>Kept with your ship</p></div>
    <div class="sails">
      <button data-each="sails" class="{{selected}}" data-action="buy" data-value="{{id}}">
        <div class="ship" style="--cloth:{{color}}"><i></i></div><b>{{name}}</b><span>{{price}}</span>
      </button>
    </div>
    <div class="goods"><div><b>Racing keel · {{level}} / 3</b><p>{{upgrade}}</p></div>
      <button data-if="improve" data-action="buy" data-value="keel">Fit · {{cost}}</button></div>
    <div class="goods"><div><b>Fresh catch · {{fish}}</b><p>{{sell}}</p></div>
      <button data-if="fish" data-action="buy" data-value="sell">Sell all · +{{total}}</button></div>
    <div class="goods"><div><b>Travel ration · {{food}} / 8</b><p>Restores 45 energy</p></div>
      <button data-if="canEat" data-action="buy" data-value="ration">Buy · 2</button></div>
  </section>
  <footer>
    <div><b>{{energy}}% energy</b> · {{food}} rations · {{fish}} fish</div>
    <nav>
      <button data-if="chart" data-action="rescue">{{rescue}}</button>
      <button class="primary" data-if="canTrade" data-action="page" data-value="shop">Shipyard</button>
      <button class="primary" data-if="shop" data-action="page" data-value="chart">Sea chart</button>
      <button data-if="replay" class="primary" data-action="replay">{{again}}</button>
    </nav>
  </footer>
</div>`;
const journalCss = panel + `
.log{width:min(91vw,750px)}.columns{display:grid;grid-template-columns:1.17fr 1fr;gap:18px;align-items:center}
.chart{position:relative;aspect-ratio:1/1;border:1px solid #7cb4bc;border-radius:12px;
 background-color:#215c74;background-image:linear-gradient(#c4eeec16 1px,transparent 1px),linear-gradient(90deg,#c4eeec16 1px,transparent 1px),
 radial-gradient(ellipse at center,#328999,#205976);background-size:12.5% 12.5%,12.5% 12.5%,100% 100%;box-shadow:inset 0 0 32px #06273d55}
.rose{position:absolute;top:4%;left:5%;color:#ffe6b5;text-align:center;font-size:11px}.rose i{display:block;
  background:linear-gradient(90deg,#ffbb71 50%,#fff6e3 50%);width:14px;height:22px;clip-path:polygon(50% 0,100% 100%,50% 73%,0 100%)}
.stop,.person,.mark{position:absolute;left:var(--x);top:var(--z);transform:translate(-50%,-50%)}
.stop{border-radius:60% 40% 60% 39%/55% 63% 41% 46%;aspect-ratio:1.1;width:var(--w);min-width:28px;padding:0;
 border:3px solid #ffe0a3;background:var(--c);color:#102539;box-shadow:0 3px #af7951,0 0 0 6px #5edbce44,0 0 0 9px #5fd5ca22;font-weight:830}
.stop.chosen,.stop:hover,.stop:focus-visible{background:#ffca5b;color:#193446;border-color:#fff6d8;outline:1.5px dashed #ffda88;outline-offset:7px;z-index:1}
.stop.done{background:#81f0d2}.person,.legend i{width:11px;height:11px;background:#ff6944;border-radius:100%;
 box-shadow:0 2px 5px #17313e80;border:2px solid white;pointer-events:none;z-index:2}
.legend{position:absolute;bottom:3%;left:4%;font-size:11px;display:flex;align-items:center;gap:5px;color:#ecfffa}.legend .mate,.mate{background:#5de4ff}
.legend{padding:2px 7px;border-radius:7px;background:#082737c2;font-size:10px;pointer-events:none}
.mark,.legend i.salvage,.legend i.eddy{width:8px;height:8px;pointer-events:none}
.mark.salvage,.legend i.salvage{background:#f39839;border:1px solid #ffe5a0;border-radius:1px}
.mark.eddy,.legend i.eddy{background:#00486f;border:2px solid #90e6ff;border-radius:50%}
@media(max-width:480px),(max-height:470px){.legend{font-size:9px;gap:3px;padding:2px 4px;left:1%;bottom:1%}}
.list{max-height:min(54vh,371px);overflow:auto;padding-right:4px}
.dest{display:grid;width:100%;grid-template-columns:29px 1fr auto;gap:7px;text-align:left;align-items:center;
 background:none;margin-top:4px;border-radius:9px;min-height:40px;padding:4px 8px}
.dest span{display:grid;align-items:center;justify-content:center;background:#bde9cc21;border-radius:50%;width:26px;height:26px;color:#b3ddd5}
.dest b{overflow-wrap:anywhere}.dest i,.dest p{font-size:11px;color:#a9c9cb;font-weight:520;font-style:normal}
.dest.chosen{border-color:#e7c372;background:#ffca6414}.dest.chosen span{background:#ffcf68;color:#183455}
.dest.done span{color:#7de4cf}.goods{padding:10px 1px;border-top:1px solid #d2e3e427}.goods button{flex-shrink:0}.goods p{font-size:12px}
.sails{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0 18px}.sails button{display:grid;justify-items:center;gap:3px;padding:12px 2px}
.ship{position:relative;background:var(--cloth);height:42px;width:44px;border-bottom:4px solid #613821;margin:0 auto 7px;
 clip-path:polygon(61% 0,100% 81%,61% 81%,61% 88%,100% 88%,90% 100%,13% 100%,0 88%,54% 88%,54% 81%,4% 81%,54% 0)}
.ship i{display:block;height:7px;background:#fff2cf;margin-top:22px}.sails span{font-size:11px}
@media(max-width:580px){.columns{grid-template-columns:1fr;gap:10px}.chart{width:min(100%,38vh);justify-self:center}.list{max-height:25vh}
  .sails{grid-template-columns:1fr 1fr}nav{flex-wrap:wrap}.note{padding:10px}.goods p{max-width:33vw}}
@media(orientation:landscape) and (max-height:665px){
  .card{max-height:96vh;padding:11px 16px}.columns{grid-template-columns:.9fr 1fr}
  .chart{width:min(100%,calc(96vh - 144px));justify-self:center}
  .list{max-height:calc(96vh - 144px)}
  .dest{padding:3px 6px;margin-top:3px;min-height:36px}.dest b{font-size:12px}.dest p{font-size:10px}
  header{margin-bottom:8px}footer{padding-top:8px;margin-top:8px}.ship{height:20px;width:26px;margin-bottom:0}
  .goods{padding:5px 0}.goods button,footer button{padding:8px 12px}.sails{margin:6px 0 9px}.sails button{padding:5px}
  .note{padding:8px 10px}
}
`;

const terrain = { harbour: '#f1b97f', arch: '#eaa574', grove: '#b6d976', mill: '#b9d99e', temple: '#e7d366', lagoon: '#9adfd4', caldera: '#da9181' };

export interface Guide {
  speaker: string;
  message: string;
}

interface BookActions {
  pin(player: Player, index: number): void;
  buy(player: Player, value: string): void;
  page(player: Player, shop: boolean): void;
  replay(player: Player): void;
  rescue(player: Player): void;
  lock(player: Player, index: number): void;
}

export function defineBook(game: GameContext, plan: SeaChart, actions: BookActions) {
  const marks = seaMarks(plan);
  const radius = Math.max(...plan.islands.map(i => Math.max(Math.abs(i.x), Math.abs(i.z + 15)) + i.radius)) + 20;
  const percent = (value: number) => Math.round(Math.min(98, Math.max(2, 50 + value * 50 / radius)) * 10) / 10;
  const dot = (p: Pick<Vec3, 'x' | 'z'>) => ({ x: percent(p.x), z: percent(p.z + 15) - 3 });
  game.hud.define('sailingLog', {
    at: 'center', modal: true, html: journal, css: journalCss,
    actions: {
      close: (p) => p.hud.widgetHandle('sailingLog').remove(),
      page: (p, v) => actions.page(p, v === 'shop'),
      pin: (p, v) => { if (/^\d{1,2}$/.test(v)) actions.pin(p, Number(v)); },
      buy: actions.buy, rescue: actions.rescue, replay: actions.replay,
    },
  });

  game.hud.define('islandLock', {
    at: 'center', modal: true,
    html: `<div class="card puzzle">
      <header><div><small>{{name}} · Sunstone</small><h2>{{title}}</h2></div>
        <button class="dismiss" data-action="close" aria-label="Close">×</button></header>
      <div class="note"><p>{{clue}}</p></div>
      <div class="dials"><button data-each="locks" data-action="turn" data-value="{{$i}}" class="{{solved}}">
        <span>{{symbol}}</span>{{name}}</button></div>
      <footer>{{detail}} <b>{{count}} / 3</b></footer>
    </div>`,
    css: panel + `.puzzle{width:min(90vw,430px)}.dials{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
      .dials button{padding:8px 2px}.dials span{font-size:35px;display:block}.dials .solved{background:#65dcb9;color:#0a333f}`,
    actions: {
      close: p => p.hud.widgetHandle('islandLock').remove(),
      turn: (p, v) => { if (/^[0-2]$/.test(v)) actions.lock(p, Number(v)); },
    },
  });
  return function show(s: Sailor, sites: Site[], shop: boolean, here: number, goal: number, canTrade: boolean, guide?: Guide, votes = '', supplies = 0) {
    const { p, fleet } = s;
    const herePos = p.position;
    const lit = sites.filter(x => x.lit).length - 1;
    const finished = lit === sites.length - 1;
    const cost = keelCost(fleet.level);
    p.hud.widget('sailingLog', {
      place: p.vehicle ? 'At sea' : sites[here].island.name,
      status: lit + ' of ' + (sites.length - 1) + ' lit',
      title: shop ? 'Shipyard' : 'Sea chart', chart: !shop, shop,
      message: guide?.message ?? '', speaker: guide?.speaker ?? '',
      coins: fleet.coins, level: fleet.level, fish: s.fish, food: s.provisions, energy: Math.ceil(s.energy),
      marks: marks.filter(m => m.kind === 'eddy' || (supplies & (1 << (m.stop - 1)))).map(m => ({ ...dot(m), kind: m.kind })),
      currents: marks.some(m => m.kind === 'eddy'),
      people: game.players.filter(q => !q.spectating && !q.bot).map(q => ({ ...dot(q.position), who: q.id === p.id ? 'self' : 'mate' })),
      stops: sites.map(({ island: i, lit, open, timber, fed }) => ({
        ...dot(i), w: Math.round(i.radius * 94 / radius), color: terrain[i.kind], id: i.index, number: i.index || 'H',
        name: i.name, task: !i.index ? 'Market and shipyard' : lit ? 'Beacon lit' : !fed ? i.kind === 'grove' ? 'Find the fruit basket' : 'Fish at the pier' :
          !open ? 'Find the sunstone' : !timber ? 'Gather driftwood' : 'Light the beacon',
        state: i.index === goal ? 'chosen' : lit && i.index ? 'done' : '',
        distance: Math.round(Math.hypot(herePos.x - i.x, herePos.z - i.z)) + ' m',
      })),
      canTrade: !shop && canTrade, improve: !!cost, cost: cost ?? 0, canEat: s.provisions < 8,
      upgrade: cost ? 'Adds 2.25 m/s to your top speed' : 'Fully upgraded',
      sell: 'Pip pays ' + fishPrice + ' coins per fish', total: fishPrice * s.fish,
      sails: (Object.keys(shipColours) as Sail[]).map((id) => ({
        id, name: shipColours[id].label, color: shipColours[id].color, selected: fleet.sail === id ? 'active' : '',
        price: fleet.sail === id ? 'Equipped' : fleet.owned.includes(id) ? 'Equip' : sailCost + ' coins',
      })),
      rescue: here || p.vehicle ? 'Return to port' : 'Back to pier',
      replay: !shop && finished, again: 'New voyage' + votes,
    });
  };
}

export function lockBook(p: Player, site: Site) {
  const { island, locks } = site;
  const temple = island.kind === 'temple';
  const vents = island.kind === 'caldera';
  const count = locks.filter(n => n === 0).length;
  p.hud.widget('islandLock', {
    name: island.name, count,
    title: temple ? 'The last sunrise' : vents ? 'Steam vents' : 'Catch the wind',
    clue: temple ? 'Tap the three seals in the order of the carving. “The star fades. A wave rises. The sun returns.”' :
      vents ? 'Cool the three vents. Each valve changes its own vent and the one to its right. The last valve affects only itself.' :
      'Turn the vanes to face north. Turning one also turns the vane on its left.',
    detail: temple ? 'One mistake resets the seals' : vents ? 'All three must be cool' : 'Green vanes face north',
    locks: locks.map((n, i) => ({
      symbol: temple ? ['☀', '★', '≋'][i] : vents ? n ? '♨' : '❄' : ['↑', '→', '↓', '←'][n],
      name: temple ? ['Sun', 'Star', 'Wave'][i] : vents ? n ? 'Hot' : 'Cool' : ['North', 'East', 'South', 'West'][n],
      solved: n === 0 ? 'solved' : '',
    })),
  });
}
