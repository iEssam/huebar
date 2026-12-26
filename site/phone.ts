import type { HuebarOptions, HuebarState } from '../src/types.js';
import type { Stage } from './stage.js';

/** A drawn phone whose page runs the real library. */
export class Phone {
  readonly el = document.createElement('div');
  private frame: HTMLIFrameElement;
  private stage: Stage | null = null;
  private options: HuebarOptions = {};
  private colors: { top?: string; bottom?: string } = {};

  constructor(parent: Element, label: string, private onScene?: () => void) {
    this.el.className = 'device';
    this.el.innerHTML = `
      <div class="phone"><div class="screen">
        <div class="bar top">${['before', 'after'].map((side) => `<div class="paint ${side}"><span>9:41</span><span class="battery"></span></div>`).join('')}</div>
        <iframe title="${label}" loading="lazy"></iframe>
        <div class="bar bottom">${['before', 'after'].map((side) => `<div class="paint ${side}"><span class="address">your-site.com</span></div>`).join('')}</div>
        <div class="divider"></div>
      </div></div>
      <label class="compare"><span>Before</span><input type="range" min="0" max="100" value="100" aria-label="Compare the bars before and after Huebar"><span>After</span></label>
      <div class="readout" aria-label="Current colors"></div>`;
    parent.append(this.el);
    this.frame = this.el.querySelector('iframe')!;
    const range = this.el.querySelector<HTMLInputElement>('.compare input')!;
    const divider = this.el.querySelector<HTMLElement>('.divider')!;
    const compare = () => {
      this.el.style.setProperty('--cut', `${100 - +range.value}%`);
      divider.hidden = +range.value === 0 || +range.value === 100;
    };
    range.addEventListener('input', compare);
    compare();
    addEventListener('message', (event) => {
      if (event.source !== this.frame.contentWindow) return;
      if (event.data?.type === 'ready') this.connect();
    });
  }

  compare(value: number) {
    const range = this.el.querySelector<HTMLInputElement>('.compare input')!;
    range.value = String(value);
    range.dispatchEvent(new Event('input'));
  }

  load(scene: string, autoplay = false) {
    this.stage = null;
    this.el.querySelector('.screen')!.classList.remove('small');
    this.frame.src = `stage.html?scene=${scene}${autoplay ? '&play' : ''}`;
  }

  configure(options: HuebarOptions, colors: { top?: string; bottom?: string }) {
    this.options = options;
    this.colors = colors;
    this.stage?.apply(options, colors);
  }

  private connect() {
    this.stage = (this.frame.contentWindow as Window & { stage: Stage }).stage;
    const { bar } = this.stage;
    bar.on('paint', (event) => this.paint(event.top, event.bottom));
    bar.on('change', (state) => this.read(state));
    this.stage.onToolbar = (small) => this.el.querySelector('.screen')!.classList.toggle('small', small);
    this.stage.apply(this.options, this.colors);
    // "Before" is the page's own background, which is all a browser has to go on.
    for (const el of this.el.querySelectorAll<HTMLElement>('.paint.before')) {
      el.style.background = this.stage.base;
      el.style.color = this.stage.baseText;
    }
    const { state } = bar;
    this.paint(state.top.color, state.bottom.color);
    this.read(state);
    this.onScene?.();
  }

  private paint(top: string, bottom: string) {
    const set = (edge: string, color: string) =>
      (this.el.querySelector<HTMLElement>(`.${edge} .after`)!.style.background = color);
    set('top', top);
    set('bottom', bottom);
  }

  private read(state: HuebarState) {
    for (const edge of ['top', 'bottom'] as const) {
      this.el.querySelector<HTMLElement>(`.${edge} .after`)!.style.color =
        state[edge].scheme === 'dark' ? '#fff' : '#000';
    }
    this.el.querySelector('.readout')!.innerHTML = (['top', 'bottom'] as const)
      .map((edge) => `<div><i style="background:${state[edge].color}"></i>${edge === 'top' ? 'Top' : 'Bottom'} <code>${state[edge].color}</code></div>`)
      .join('');
  }
}
