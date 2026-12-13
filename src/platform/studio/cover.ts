import { Camera, Check, ImagePlus, RotateCcw, X, createElement } from 'lucide';
import { coverLimit } from '../cover';
import { h } from '../ui/dom';
import './cover.css';

interface CoverOptions {
  current?: string;
  removable: boolean;
  capture?: () => Promise<string>;
  save(jpeg?: string): void | Promise<void>;
  local?: boolean;
  parent?: HTMLElement;
}

const icon = (shape: typeof X) => createElement(shape, { 'aria-hidden':'true' });
const width = 960, height = 540;
const clamp = (n: number, range: number) => Math.max(-range, Math.min(range,n));

/** The editable source stays local, only the selected crop enters the project.
 * Re-encoding also strips location data and other embedded image metadata. */
export function openCover(options: CoverOptions) {
  const dialog = h<'dialog'>('dialog.cover-studio', { 'aria-label':'Game cover' });
  const status = h('p', {role:'status'});
  const canvas = h<'canvas'>('canvas',{ width,height,tabIndex:0,'aria-label':'Cover crop. Drag or use the arrow keys to frame the image.' });
  const ctx = canvas.getContext('2d', { alpha:false })!;
  const preview = h('div.cs-preview',{},canvas);
  const zoom = h<'input'>('input',{type:'range',min:1,max:3,step:.01,value:'1','aria-label':'Cover zoom'});
  const file = h<'input'>('input',{ type:'file',accept:'image/jpeg,image/png,image/webp',hidden:true,'aria-label':'Choose cover image' });
  const label = h('span',{},'100%');
  const close = h<'button'>('button',{type:'button','aria-label':'Close cover editor',onclick:() => dialog.close()},icon(X));
  const main = h('div.cs-work');
  let busy = false, image: HTMLImageElement | undefined, x = 0, y = 0;
  let drag: { x:number; y:number; atX:number; atY:number } | undefined;
  const run = async (task: () => Promise<void>) => {
    if (busy || !dialog.open) return;
    busy = true;
    main.inert = true;
    status.classList.remove('problem');
    status.textContent = '';
    try { await task(); }
    catch (e) { status.classList.add('problem'); status.textContent = e instanceof Error ? e.message : 'Could not load this image.'; }
    finally { busy = false; main.inert = false; }
  };
  function draw() {
    if (!image) return;
    const scale = Math.max(width/image.naturalWidth,height/image.naturalHeight) * zoom.valueAsNumber;
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
    x = clamp(x,Math.max(0,(w-width)/2));
    y = clamp(y,Math.max(0,(h-height)/2));
    const bg = ctx.createLinearGradient(0,0,0,height);
    bg.addColorStop(0,'#87c5ed');
    bg.addColorStop(1,'#e1f5ff');
    ctx.fillStyle = bg;
    ctx.fillRect(0,0,width,height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image,(width-w)/2+x,(height-h)/2+y,w,h);
    label.textContent = Math.round(100*zoom.valueAsNumber) + '%';
  }
  function reset() {
    x = y = 0;
    zoom.value = '1';
    draw();
  }
  async function load(src: string) {
    const next = new Image();
    next.src = src;
    await next.decode();
    if (!dialog.open) return;
    image = next;
    preview.classList.add('loaded');
    reset();
    save.disabled = false;
    status.textContent = 'Drag to reframe or use the arrow keys. The saved cover is 960 × 540.';
  }
  const upload = h('button',{ type:'button',onclick:() => file.click() },icon(ImagePlus),'Choose image');
  file.onchange = () => {
    const data = file.files?.[0];
    file.value = '';
    if (!data) return;
    void run(async () => {
      if (!['image/jpeg','image/png','image/webp'].includes(data.type) || data.size > 12*1024*1024)
        throw Error('Choose a JPG, PNG or WebP up to 12 MB.');
      const url = URL.createObjectURL(data);
      try { await load(url); } finally { URL.revokeObjectURL(url); }
    });
  };
  const snap = async () => {
    status.textContent = 'Reading the game canvas…';
    await load(await options.capture!());
  };
  const camera = options.capture ? h('button',{ type:'button',onclick:() => void run(snap) },icon(Camera),options.local ? 'Use 3D view' : 'Take snapshot') : null;
  const remove = options.removable ? h('button',{ type:'button',onclick:() => void run(async () => {
    if (!confirm('Remove the custom Studio cover from this draft?')) return;
    await options.save();
    dialog.close();
  }) },'Remove cover') : null;
  const save = h<'button'>('button.primary',{ type:'button',disabled:true,onclick:() => void run(async () => {
    if (!image) return;
    let jpeg = '';
    for (const quality of [.90,.82,.72]) {
      const output = canvas.toDataURL('image/jpeg',quality);
      if (!output.startsWith('data:image/jpeg;base64,')) throw Error('JPEG export unavailable.');
      jpeg = output.slice(output.indexOf(',')+1);
      if (jpeg.length <= Math.floor(coverLimit/3)*4) break;
    }
    status.textContent = options.local ? 'Saving…' : 'Building the preview…';
    await options.save(jpeg);
    dialog.close();
  }) },icon(Check),'Save cover');
  zoom.oninput = draw;
  canvas.onpointerdown = (e) => {
    if (!image) return;
    canvas.setPointerCapture(e.pointerId);
    drag = { x:e.clientX,y:e.clientY,atX:x,atY:y };
  };
  canvas.onpointermove = (e) => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
    const scale = width/canvas.clientWidth;
    x = drag.atX+(e.clientX-drag.x)*scale;
    y = drag.atY+(e.clientY-drag.y)*scale;
    draw();
  };
  canvas.onlostpointercapture = () => { drag = undefined; };
  canvas.onkeydown = (e) => {
    const step = e.shiftKey ? 32 : 6;
    if (e.key === 'ArrowLeft') x -= step;
    else if (e.key === 'ArrowRight') x += step;
    else if (e.key === 'ArrowUp') y -= step;
    else if (e.key === 'ArrowDown') y += step;
    else return;
    e.preventDefault();
    draw();
  };
  main.append(h('div.cs-row',{},upload,camera),preview,
    h('div.cs-row',{},h('span',{},'Zoom'),zoom,label,h('button',{ type:'button',onclick:reset,'aria-label':'Reset crop' },icon(RotateCcw))),
    h('div.cs-actions',{},remove,h('span',{},'Only this draft changes.'),save),file);
  dialog.append(h('header',{},icon(Camera),h('h2',{},'Game cover'),close),main,status);
  dialog.onkeydown = (e) => e.stopPropagation();
  dialog.onclose = () => { image = undefined; dialog.remove(); };
  (options.parent??document.body).append(dialog);
  dialog.showModal();
  if (options.capture && !options.current) void run(snap);
  else if (options.current) void run(() => load('data:image/jpeg;base64,' + options.current));
  else status.textContent = 'Choose a JPG, PNG or WebP from your device.';
  return dialog;
}
