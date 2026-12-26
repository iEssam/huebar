import { parseColor, schemeOf } from '../src/color.js';
import type { HuebarOptions, HuebarState } from '../src/types.js';
import type { Stage } from './stage.js';

/** A drawn phone whose page runs the real library. */
export class Phone {
  readonly el = document.createElement('div');
  private frame: HTMLIFrameElement;
  private fold: HTMLButtonElement;
  private stage: Stage | null = null;
  private options: HuebarOptions = {};
  private colors: { top?: string; bottom?: string } = {};

  constructor(parent: Element, label: string, private onScene?: () => void) {
    this.el.className = 'device';
    this.el.innerHTML = `
      <div class="phone"><div class="screen">
        <div class="bar top">${['before', 'after'].map((side) => `<div class="paint ${side}"><span>9:41</span><span class="address">your-site.com</span><span class="battery"></span></div>`).join('')}</div>
        <iframe title="${label}" loading="lazy"></iframe>
        <div class="bar bottom">${['before', 'after'].map((side) => `<div class="paint ${side}"><span class="address">your-site.com</span></div>`).join('')}</div>
        <div class="bar side">${['before', 'after'].map((side) => `<div class="paint ${side}"><span>9:41</span><i></i><i></i></div>`).join('')}</div>
        <div class="divider"></div>
      </div></div>
      <button type="button" class="fold" hidden></button>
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
    this.fold = this.el.querySelector('.fold')!;
    this.fold.addEventListener('click', () => this.open(!this.el.classList.contains('open')));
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
    this.el.querySelector('.screen')!.classList.remove('small', 'through');
    this.fold.hidden = scene !== 'duo';
    this.el.classList.toggle('duo', scene === 'duo');
    this.open(false);
    this.frame.src = `stage.html?scene=${scene}${autoplay ? '&play' : ''}`;
  }

  /** Fold or unfold the iPhone Duo. */
  private open(open: boolean) {
    this.el.classList.toggle('open', open);
    this.fold.textContent = open ? 'Close the phone' : 'Open the phone';
    if (this.stage) this.read(this.stage.bar.state);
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
    if (this.el.classList.contains('duo')) {
      const window = this.frame.contentWindow!;
      const side = () => this.stage && this.read(this.stage.bar.state);
      for (const type of ['scroll', 'resize']) window.addEventListener(type, () => window.requestAnimationFrame(side));
    }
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
    const ink = (edge: string, scheme: string) =>
      (this.el.querySelector<HTMLElement>(`.${edge} .after`)!.style.color = scheme === 'dark' ? '#fff' : '#000');
    ink('top', state.top.scheme);
    ink('bottom', state.bottom.scheme);
    this.el.querySelector('.screen')!.classList.toggle('through', state.bottom.transparent);

    let bars = [['Top', state.top.color], ['Bottom', state.bottom.transparent ? 'transparent' : state.bottom.color]];
    if (this.el.classList.contains('duo') && this.stage) {
      const color = this.stage.side();
      this.el.querySelector<HTMLElement>('.side .after')!.style.background = color;
      ink('side', schemeOf(parseColor(color)!));
      // Closed, there is no top bar. Open, there is only a top bar.
      bars = this.el.classList.contains('open') ? [bars[0]!] : [['Side', color], bars[1]!];
    }
    this.el.querySelector('.readout')!.innerHTML = bars
      .map(([name, color]) => `<div><i style="background:${color}"></i>${name} <code>${color}</code></div>`)
      .join('');
  }
}
