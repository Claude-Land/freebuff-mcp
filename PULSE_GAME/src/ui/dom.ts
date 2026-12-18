type Props = Record<string, unknown>;
type Child = Node | string | number | false | null | undefined | Child[];

/** Small hyperscript helper: el('button', {class:'btn', onClick}, 'Play'). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class' || key === 'className') {
        node.className = String(value);
      } else if (key === 'style' && typeof value === 'object') {
        for (const [s, v] of Object.entries(value as Record<string, string | number | null | undefined>)) {
          if (v === null || v === undefined) continue;
          if (s.startsWith('--')) node.style.setProperty(s, String(v));
          else (node.style as unknown as Record<string, string>)[s] = String(v);
        }
      } else if (key === 'dataset' && typeof value === 'object') {
        for (const [d, v] of Object.entries(value as Record<string, string>)) {
          if (v !== undefined && v !== null) (node.dataset as Record<string, string>)[d] = String(v);
        }
      } else if (key === 'onClick' || key === 'onInput' || key === 'onChange' || key === 'onPointerDown' || key === 'onPointerUp' || key === 'onKeyDown') {
        if (typeof value === 'function') node.addEventListener(
          key === 'onClick' ? 'click' : key === 'onInput' ? 'input' : key === 'onChange' ? 'change' : key === 'onKeyDown' ? 'keydown' : key === 'onPointerDown' ? 'pointerdown' : 'pointerup',
          value as EventListener,
        );
      } else if (key === 'value' && (node instanceof HTMLInputElement || node instanceof HTMLSelectElement || node instanceof HTMLTextAreaElement)) {
        node.value = String(value);
      } else if (key === 'checked' && node instanceof HTMLInputElement) {
        node.checked = Boolean(value);
      } else if (value === true) {
        node.setAttribute(key, '');
      } else {
        node.setAttribute(key, String(value));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(parent: Node, children: Child[]): void {
  for (const c of children) {
    if (c === false || c === null || c === undefined) continue;
    if (Array.isArray(c)) appendChildren(parent, c);
    else if (c instanceof Node) parent.appendChild(c);
    else parent.appendChild(document.createTextNode(String(c)));
  }
}

export function clear(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function icon(name: string, cls = 'icon', alt = ''): HTMLImageElement {
  return el('img', { class: cls, src: `assets/pulse/Icons/icon_${name}.png`, alt, draggable: 'false' });
}

export function img(src: string, alt = '', cls = ''): HTMLImageElement {
  return el('img', { class: cls, src, alt, draggable: 'false' });
}

export function button(label: string | Node, opts: { class?: string; onClick?: () => void; icon?: string; iconRight?: string; disabled?: boolean; title?: string; ariaLabel?: string } = {}): HTMLButtonElement {
  const btn = el(
    'button',
    {
      class: `btn ${opts.class ?? 'btn-ghost'}`,
      type: 'button',
      onClick: opts.onClick,
      disabled: opts.disabled,
      title: opts.title,
      'aria-label': opts.ariaLabel,
    },
    opts.icon ? icon(opts.icon, 'btn-icon', '') : null,
    el('span', { class: 'btn-label' }, label),
    opts.iconRight ? icon(opts.iconRight, 'btn-icon btn-icon-right', '') : null,
  );
  return btn;
}

export function cssUrl(path: string): string {
  return `url("${path}")`;
}

export function loadImageElement(src: string, alt = '', cls = ''): HTMLImageElement {
  const im = el('img', { src, alt, class: cls, draggable: 'false' });
  im.decoding = 'async';
  im.loading = 'lazy';
  return im;
}

export function toast(message: string, kind: 'info' | 'success' | 'error' = 'info'): void {
  const host = document.getElementById('toast-host');
  if (!host) return;
  const node = el('div', { class: `toast toast-${kind}` }, message);
  host.appendChild(node);
  requestAnimationFrame(() => node.classList.add('show'));
  window.setTimeout(() => {
    node.classList.remove('show');
    window.setTimeout(() => node.remove(), 320);
  }, 2800);
}

export function drawRarityDot(color: string): HTMLElement {
  return el('span', { class: 'rarity-dot', style: { background: color } });
}

export function formatLongDate(ts: number, lang: 'fr' | 'en'): string {
  try {
    return new Date(ts).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', { month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}
