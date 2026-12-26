import { createHuebar } from '../src/index.js';
import { toHex } from '../src/color.js';
import { Root } from '../src/painter.js';
import { Sampler } from '../src/sampler.js';
import type { Huebar, HuebarOptions } from '../src/types.js';

export interface Stage {
  bar: Huebar;
  base: string;
  baseText: string;
  apply(options: HuebarOptions, colors: { top?: string; bottom?: string }): void;
  onToolbar: ((small: boolean) => void) | null;
  /** The color beside the page. Safari only has side bars on the top page, so a frame has to ask. */
  side(): string;
}

const params = new URLSearchParams(location.search);
const scene = params.get('scene') ?? 'sections';
const root = document.documentElement;
const page = document.getElementById('page')!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

let base = '#ffffff';
let baseText = '#000';
let started = null as ((bar: Huebar) => void) | null;

const section = (color: string, text: string, title: string, copy: string) =>
  `<section style="background:${color};color:${text}"><h1>${title}</h1><p>${copy}</p></section>`;

const setups: Record<string, () => void> = {
  sections() {
    page.innerHTML =
      section('#f4d63a', '#14161a', 'Lemon', 'Scroll to pass each color through the bars.') +
      section('#ff5b35', '#14161a', 'Tomato', 'The bottom bar changes first on the way down.') +
      section('#123a2e', '#cfe8d6', 'Pine', 'Then the top bar catches up.') +
      section('#a9d3f5', '#14161a', 'Sky', 'Each edge is read separately.') +
      section('#4a1942', '#ffd9ee', 'Plum', 'Scroll back and it all runs in reverse.');
  },
  article() {
    page.innerHTML = `
      <header class="masthead">The Daily Bar</header>
      <article data-huebar-bottom="transparent"><h1>Let the page show through</h1>${
        ['#1d4ed8', '#e11d48', '#0f766e', '#f59e0b', '#7c3aed', '#111827'].map((color, i) =>
          `<p>Paragraph ${i + 1}. The top bar takes the color of this header. The bottom bar has no color of its own, so the text and pictures scroll past behind its buttons.</p><p>Nothing here is fixed to the bottom of the screen, which is what makes Safari draw glass there.</p><figure style="background:${color}"></figure>`).join('')
      }</article>`;
  },
  duo() {
    setups.sections!();
  },
  gradient() {
    page.innerHTML = '<div class="sky"><h1>Night to noon</h1><p>One gradient, 2400 pixels tall.</p></div>';
  },
  backdrop() {
    root.classList.add('backdrop');
    page.innerHTML = `<h1>Low tide</h1>${['#fff4dc', '#0e3b43', '#ffcf56', '#f7f3ff'].map((color, i) =>
      `<section class="slab" style="background:${color};color:${i === 1 ? '#fff' : '#14161a'}"><p>The gradient behind this card never moves.</p></section>`).join('')}`;
  },
  glow() {
    page.innerHTML = '<div class="glow"></div><section class="app"><div><h1>Evening set</h1><p>The color behind this text ignores the pointer.</p></div><button id="g">Change the lights</button></section>';
    const glow = document.querySelector('.glow')!;
    document.getElementById('g')!.onclick = () => glow.classList.toggle('late');
  },
  pull() {
    page.innerHTML =
      section('#f7efe2', '#14161a', 'The last page', 'Scroll to the end, then press the button.') +
      section('#f7efe2', '#14161a', '', 'Almost there.') +
      '<section style="background:#7a2048;color:#fff"><h1>The end</h1><p>The pulled area is the color of this footer.</p><button id="p">Pull past the end</button></section>';
    const button = document.getElementById('p')!;
    button.style.marginTop = '1rem';
    button.onclick = () => {
      scrollTo(0, root.scrollHeight);
      // The shift would move the reading points, so hold what is there now.
      const { color } = bar.state.bottom;
      root.style.setProperty('--end', color);
      const release = bar.push({ top: bar.state.top.color, bottom: color }, false);
      page.classList.add('pulled');
      setTimeout(() => page.classList.remove('pulled'), 1100);
      setTimeout(() => {
        root.style.removeProperty('--end');
        release();
      }, 1600);
    };
  },
  light() {
    page.innerHTML =
      section('#ffd9e6', '#14161a', 'Small shop', 'Running the light edition.') +
      section('linear-gradient(#24527a,#5cc2b8)', '#fff', 'Opening hours', 'Gradients are read at the exact point.') +
      section('#fff', '#14161a', 'Find us', 'Plain sections need no setup.') +
      section('#2f3e1f', '#eaf5d9', 'Thank you', 'Scroll back up.');
  },
  tailwind() {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'tailwind.css';
    document.head.append(link);
    page.innerHTML = `
      <section class="bg-amber-300"><h1>Detected</h1><p>No class here, so the bars match the page.</p></section>
      <section class="bg-emerald-700 huebar-indigo-950" style="color:#fff"><h1>huebar-indigo-950</h1><p>Both bars hold indigo over this green.</p></section>
      <section class="bg-amber-300"><h1>Detected</h1><p>And back to the page.</p></section>
      <section class="bg-emerald-700 huebar-bottom-rose-500" style="color:#fff"><h1>huebar-bottom-rose-500</h1><p>Only the bottom bar changes.</p></section>`;
  },
  modal() {
    page.innerHTML = `
      <section class="app" style="background:#6fc2a5">
        <div><h1>Basket</h1><ul><li>Dates, 1 kg</li><li>Cardamom</li><li>Arabic coffee</li></ul></div>
        <button id="open">Check out</button>
      </section>
      <dialog aria-labelledby="t"><h1 id="t">Nearly done</h1><p>The bottom bar now belongs to this sheet.</p><button id="close">Close</button></dialog>`;
    const dialog = document.querySelector('dialog')!;
    document.getElementById('open')!.onclick = () => dialog.showModal();
    document.getElementById('close')!.onclick = () => dialog.close();
    dialog.onclick = (event) => event.target === dialog && dialog.close();
  },
  theme() {
    base = '#f2efe4';
    root.classList.add('theme');
    page.innerHTML = '<section class="app"><div><h1>Evening reading</h1><p>The bars fade along with the page.</p></div><button id="t">Switch to dark</button></section>';
    const button = document.getElementById('t')!;
    button.onclick = () => {
      button.textContent = root.classList.toggle('dark') ? 'Switch to light' : 'Switch to dark';
    };
  },
  routes() {
    const routes: Record<string, [string, string, string]> = {
      Home: ['#ffb3c7', '#14161a', 'Welcome'],
      Journal: ['#28334a', '#e4ecff', 'Field notes'],
      Shop: ['#d8e84c', '#14161a', 'New arrivals'],
    };
    const go = (name: string) => {
      const [color, text, title] = routes[name]!;
      history.replaceState(null, '', `?scene=routes&page=${name.toLowerCase()}`);
      page.innerHTML = `<section class="routes" style="background:${color};color:${text};justify-content:space-between">
        <div><h1>${title}</h1><p>The whole page was replaced.</p></div>
        <nav>${Object.keys(routes).map((r) => `<button${r === name ? ' aria-current="page"' : ''}>${r}</button>`).join('')}</nav></section>`;
      page.querySelectorAll('button').forEach((b) => (b.onclick = () => {
        go(b.textContent!);
        page.querySelector<HTMLElement>('[aria-current]')!.focus();
      }));
    };
    go('Home');
  },
  canvas() {
    page.innerHTML = '<canvas data-huebar="auto"></canvas><section class="over"><h1>Slow tide</h1><p>Drawn with 2D canvas.</p></section>';
    const canvas = document.querySelector('canvas')!;
    const c = canvas.getContext('2d')!;
    canvas.width = 300;
    canvas.height = 480;
    const draw = (time: number) => {
      const t = time / 1000;
      for (let i = 7; i >= 0; i--) {
        c.fillStyle = `hsl(${(200 + i * 14 + t * 22) % 360} 62% ${24 + i * 5}%)`;
        c.beginPath();
        c.moveTo(0, 0);
        const y = 60 + i * 62;
        c.lineTo(0, y);
        for (let x = 0; x <= 300; x += 10) c.lineTo(x, y + Math.sin(x / 48 + t + i) * 18);
        c.lineTo(300, 0);
        c.fill();
      }
      if (!calm) requestAnimationFrame(draw);
    };
    draw(0);
  },
  webgl() {
    page.innerHTML = '<canvas></canvas><section class="over"><h1>Aurora</h1><p>A fragment shader, sampled after each draw.</p></section>';
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl');
    if (!gl) {
      page.innerHTML = section('#1c1140', '#fff', 'No WebGL here', 'Your browser has it turned off.');
      return;
    }
    canvas.width = 300;
    canvas.height = 480;
    gl.viewport(0, 0, 300, 480);
    const program = gl.createProgram();
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    };
    compile(gl.VERTEX_SHADER, 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}');
    compile(gl.FRAGMENT_SHADER, `precision mediump float;varying vec2 v;uniform float t;
      vec3 hue(float h){return .5+.5*cos(6.2831*(h+vec3(0.,.33,.67)));}
      void main(){float w=sin(v.x*2.2+t*.7)*.08+sin(v.x*4.-t*.4)*.04;
      float y=v.y+w;vec3 c=mix(hue(t*.05+.55),hue(t*.05+.95),smoothstep(0.,1.,y));
      gl_FragColor=vec4(c*(.45+.4*y),1.);}`);
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(program, 'p'), 2, gl.FLOAT, false, 0, 0);
    const time = gl.getUniformLocation(program, 't');
    started = (bar) => {
      let frame = 0;
      const draw = (now: number) => {
        gl.uniform1f(time, now / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (frame++ % 8 === 0) bar.sample();
        if (!calm) requestAnimationFrame(draw);
      };
      draw(0);
    };
  },
  toolbar() {
    page.innerHTML = `<section class="list"><h1>Playlist</h1><p>Scroll to collapse the bar.</p>${'<div></div>'.repeat(12)}</section>
      <div class="player"><span>Now playing</span><span id="h"></span></div>`;
    let last = 0;
    addEventListener('scroll', () => {
      if (Math.abs(scrollY - last) < 12) return;
      stage.onToolbar?.(scrollY > last && scrollY > 20);
      last = scrollY;
    }, { passive: true });
    started = (bar) => {
      const label = document.getElementById('h')!;
      const read = () => (label.textContent = `${Math.round(bar.viewport.height)}px tall`);
      bar.on('viewport', read);
      read();
    };
  },
};

(setups[scene] ?? setups.sections!)();

/** The light edition has no events, so the drawn bars check it once a frame. */
async function lightBar(): Promise<Huebar> {
  const light = (await import('./light.js')).createHuebar();
  const inert = createHuebar({ auto: false, themeColor: false, cssVars: false, strips: false });
  inert.destroy();
  return new Proxy(inert, {
    get(target, name) {
      if (name === 'configure') return () => {};
      if (name === 'on') {
        return (type: string, listener: (event: unknown) => void) => {
          let last = '';
          const check = () => {
            const { state } = light;
            if (JSON.stringify(state) !== last) {
              last = JSON.stringify(state);
              listener(type === 'paint' ? { top: state.top.color, bottom: state.bottom.color } : bar.state);
            }
            requestAnimationFrame(check);
          };
          if (type !== 'viewport') check();
          return () => {};
        };
      }
      if (name === 'state') {
        const { top, bottom } = light.state;
        return { top: { ...top, transparent: false }, bottom: { ...bottom, transparent: false }, left: null, right: null };
      }
      return Reflect.get(name in light ? light : target, name);
    },
  });
}

const bar = scene === 'light' ? await lightBar() : createHuebar({ strips: true });

const sampler = new Sampler();
sampler._options = { probes: [], probeOffset: 4, minCoverage: 0.4, media: true, mediaInterval: 120 };
sampler._base = new Root()._base;

const stage: Stage = {
  bar,
  base,
  baseText,
  onToolbar: null,
  side: () => {
    sampler._begin(performance.now(), true);
    return toHex(sampler._read('right')?._color ?? [1, 1, 1, 1]);
  },
  apply(options, colors) {
    bar.configure(options);
    const bottom = scene === 'light' && colors.bottom === 'transparent' ? null : colors.bottom;
    bar.set({ top: colors.top ?? null, bottom: bottom ?? null });
  },
};
(window as unknown as { stage: Stage }).stage = stage;
started?.(bar);
parent.postMessage({ type: 'ready' }, location.origin);

// Drift through the page until someone takes over.
if (params.has('play') && !calm) {
  let playing = true;
  let start = 0;
  const stop = () => (playing = false);
  for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) addEventListener(type, stop, { passive: true, once: true });
  const drift = (now: number) => {
    if (!playing) return;
    start ||= now;
    const range = root.scrollHeight - innerHeight;
    scrollTo(0, (range * (1 - Math.cos(((now - start) / 16000) * 2 * Math.PI))) / 2);
    requestAnimationFrame(drift);
  };
  requestAnimationFrame(drift);
}
