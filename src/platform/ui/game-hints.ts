interface NetworkHints {
  saveData?: boolean;
  effectiveType?: string;
  downlink?: number;
}

/** Never trade a constrained connection for a speculative download. */
export function allowGameHints(network?: NetworkHints, memory?: number) {
  return !network?.saveData && !['slow-2g', '2g', '3g'].includes(network?.effectiveType ?? '') &&
    (network?.downlink === undefined || network.downlink >= 2) && (memory === undefined || memory > 2);
}

export function canWarmAssets() {
  const device = navigator as Navigator & { connection?: NetworkHints; deviceMemory?: number };
  return allowGameHints(device.connection, device.deviceMemory);
}

/** Only fetch a card's hashed entry module. Let the browser compile/cache it,
 * but keep map construction, game code, account access and rooms behind a click. */
export function hintGames(root: HTMLElement, selected: () => string | null) {
  const files = new Map([...document.head.querySelectorAll<HTMLMetaElement>('meta[name="blockyard-client"]')].map(m => [m.dataset.game!, m.content]));
  if (!files.size) return;
  const card = (target: EventTarget | null) => target instanceof Element ? target.closest<HTMLElement>('button.home-card,button.library-card') : null;
  let timer: number | undefined;
  let last = -Infinity;
  let count = 0;
  let current = '';
  const prefetch = (button: HTMLElement, direct: boolean) => {
    const game = selected();
    if (!game || document.hidden || root.classList.contains('hidden') || !button.getClientRects().length) return;
    if (!canWarmAssets()) return;
    if (game !== current) { count = 0; current = game; last = -Infinity; }
    const id = button.dataset.game ?? '';
    const href = files.get(id);
    if (!href || id === game) return;
    if (!direct && (count >= 2 || performance.now() - last < 900)) return;
    if ([...document.head.querySelectorAll<HTMLLinkElement>('link[rel=modulepreload]')].some(link => link.getAttribute('href') === href)) return;
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = href;
    link.crossOrigin = 'anonymous';
    link.fetchPriority = direct ? 'auto' : 'low';
    link.onerror = () => link.remove();
    document.head.append(link);
    count++;
    last = performance.now();
  };
  const schedule = (e: PointerEvent | FocusEvent) => {
    if ('pointerType' in e && e.pointerType === 'touch') return;
    const button = card(e.target);
    if (!button || card(e.relatedTarget) === button) return;
    clearTimeout(timer);
    timer = window.setTimeout(() => prefetch(button, false), 150);
  };
  const leave = (e: PointerEvent | FocusEvent) => {
    if (card(e.target) !== card(e.relatedTarget)) clearTimeout(timer);
  };
  root.addEventListener('pointerover', schedule);
  root.addEventListener('pointerout', leave);
  root.addEventListener('focusin', schedule);
  root.addEventListener('focusout', leave);
  root.addEventListener('pointerdown', e => {
    clearTimeout(timer);
    const button = card(e.target);
    if (button && e.button === 0 && e.isPrimary) prefetch(button, true);
  });
}
