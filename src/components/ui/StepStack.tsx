import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

export type Step = {
  content: ReactNode;
  label: string;
};

type Props = {
  steps: Step[];
  marquee?: string;
  length?: number;
  aspect?: number;
  radius?: number;
  tint?: string;
  tintInk?: string;
  curl?: number;
  bounce?: number;
  children?: ReactNode;
  marqueeClassName?: string;
  className?: string;
};

const SEG = 16;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

function Face({ step }: { step: Step }) {
  const mask =
    'radial-gradient(circle at 50% 0%, #000 calc(var(--fill) * 130% - 22%), transparent calc(var(--fill) * 130% - 4%))';
  return (
    <>
      <div className="absolute inset-0">{step.content}</div>
      <div
        className="absolute inset-0"
        style={{
          ['--step-bg' as string]: 'var(--tint)',
          ['--step-ink' as string]: 'var(--tint-ink)',
          ['--step-mute' as string]: 'color-mix(in srgb, var(--tint-ink) 78%, transparent)',
          ['--step-accent' as string]: 'var(--tint-ink)',
          ['--step-track' as string]: 'color-mix(in srgb, var(--tint-ink) 28%, transparent)',
          maskImage: mask,
          WebkitMaskImage: mask,
        }}
      >
        {step.content}
      </div>
      <span
        className="pointer-events-none absolute inset-0"
        style={{
          background: 'linear-gradient(0deg, transparent 35%, #171C19)',
          opacity: 'var(--sh)',
        }}
      />
      <span
        className="pointer-events-none absolute inset-0 bg-[#171C19]"
        style={{ opacity: 'var(--dim)' }}
      />
    </>
  );
}

function Strip({ step, k }: { step: Step; k: number }) {
  const top = 1 - (k + 1) / SEG;
  const bottom = k / SEG;
  const pct = (v: number) => `calc(${(v * 100).toFixed(3)}% - 1px)`;
  return (
    <div
      className="absolute left-0 w-full [transform-style:preserve-3d]"
      style={{
        bottom: k === 0 ? 0 : '100%',
        height: k === 0 ? `${100 / SEG}%` : '100%',
        transformOrigin: '50% 100%',
        transform: k === 0 ? undefined : 'rotateX(calc(var(--c) * 1deg))',
      }}
    >
      <div
        className="absolute left-0 w-full overflow-hidden"
        style={{
          top: `${-(SEG - 1 - k) * 100}%`,
          height: `${SEG * 100}%`,
          borderRadius: 'var(--radius)',
          clipPath: `inset(${pct(top)} 0 ${pct(bottom)} 0)`,
        }}
      >
        <Face step={step} />
      </div>
      {k + 1 < SEG && <Strip step={step} k={k + 1} />}
    </div>
  );
}

export function StepStack({
  steps,
  marquee = 'How ReLoop Works',
  length = 4,
  aspect = 1.12,
  radius = 24,
  tint = 'var(--accent)',
  tintInk = 'var(--text-on-accent)',
  curl = 110,
  bounce = 0.5,
  children,
  marqueeClassName = '',
  className = '',
}: Props) {
  const section = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const settings = useRef({ aspect, curl, bounce });

  useEffect(() => {
    settings.current = { aspect, curl, bounce };
  });

  useEffect(() => {
    const sec = section.current!;
    const pane = panel.current!;
    const els = [...pane.querySelectorAll<HTMLDivElement>('[data-step]')];
    const band = pane.querySelector<HTMLDivElement>('[data-band]');
    const unit = pane.querySelector<HTMLSpanElement>('[data-unit]');
    const deck = pane.querySelector<HTMLDivElement>('[data-deck]');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const n = els.length;
    const spring = els.map(() => ({ x: reduced ? 1 : 0, v: 0 }));
    const lean = { x: 0, v: 0 };
    let raf = 0;
    let then = performance.now();
    let clock = 0;
    let P = -1;
    let lastP = 0;
    let W = 0;
    let H = 0;
    let size = { w: 0, h: 0 };
    let unitW = 1;

    const layout = () => {
      W = pane.clientWidth;
      H = pane.clientHeight;
      const { aspect: asp } = settings.current;
      const w = W < 640 ? Math.min(W * 0.72, 320) : Math.min(W * 0.25, 350, (H * 0.54) / asp);
      size = { w, h: w * asp };
      els.forEach((el) => {
        el.style.width = `${w}px`;
        el.style.height = `${size.h}px`;
        el.style.margin = `${-size.h / 2}px 0 0 ${-w / 2}px`;
      });
      unitW = unit?.offsetWidth || 1;
      if (deck) deck.style.perspective = `${Math.max(800, W * 0.9)}px`;
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - then) / 1000);
      then = now;
      clock += dt;
      const { curl: cVal, bounce: bVal } = settings.current;

      const rect = sec.getBoundingClientRect();
      const target = reduced ? 0.86 : clamp(-rect.top / Math.max(1, rect.height - H));
      P = P < 0 ? target : P + (target - P) * (1 - Math.exp(-dt * 6));
      pane.style.setProperty('--p', P.toFixed(4));
      const speed = (P - lastP) / Math.max(dt, 1e-3);
      lastP = P;

      const FIRST = 0.07;
      const LAST = 0.9;
      const GAP = n > 1 ? (LAST - FIRST) / n : LAST - FIRST;
      const RISE = Math.min(0.12, GAP * 0.7);

      const k = 110;
      const c = 2 * Math.sqrt(k) * (1 - bVal * 0.55);
      const sub = Math.ceil(dt / 0.008);
      els.forEach((_, i) => {
        const goal = reduced ? 1 : clamp((P - FIRST - i * GAP) / RISE);
        const s = spring[i];
        for (let q = 0; q < sub; q++) {
          const h = dt / sub;
          s.v += (k * (goal - s.x) - c * s.v) * h;
          s.x += s.v * h;
        }
      });

      const leanGoal = reduced ? 0 : clamp(speed * 26, -1, 1);
      for (let q = 0; q < sub; q++) {
        const h = dt / sub;
        lean.v += (40 * (leanGoal - lean.x) - 2 * Math.sqrt(40) * 0.7 * lean.v) * h;
        lean.x += lean.v * h;
      }

      els.forEach((el, i) => {
        const x = clamp(spring[i].x, -0.1, 1.15);
        const up = clamp(x);
        if (x <= 0.001 && !reduced) {
          el.style.visibility = 'hidden';
          return;
        }
        el.style.visibility = 'visible';
        let over = 0;
        for (let j = i + 1; j < n; j++) over += clamp(spring[j].x);
        const back = over;
        const rest = up * (1 - Math.min(1, back));

        const sway = Math.sin(clock * 0.8 + i * 1.7);
        const y = (1 - x) * (H / 2 + size.h * 0.95) - back * size.h * 0.075 + sway * 3 * rest;
        const z = Math.sin(Math.PI * up) * 60;
        const rx = 12 * (1 - up) + lean.x * 8 * up;
        const rz =
          (i % 2 ? 1 : -1) * 7 * (1 - up) ** 1.5 +
          Math.sin(clock * 0.6 + i * 1.3) * 0.8 * rest;
        const scale = 1 - back * 0.05;
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, ${z.toFixed(1)}px) rotateX(${rx.toFixed(2)}deg) rotateZ(${rz.toFixed(2)}deg) scale(${scale.toFixed(4)})`;

        const bend = reduced ? 0 : cVal * (1 - up) ** 1.4;
        el.style.setProperty('--c', (bend / (SEG - 1)).toFixed(3));
        const flat = bend < 0.3;
        (el.children[0] as HTMLElement).style.visibility = flat ? 'hidden' : '';
        (el.children[1] as HTMLElement).style.visibility = flat ? '' : 'hidden';
        el.style.setProperty('--sh', Math.min(0.55, bend / 160).toFixed(3));
        el.style.setProperty('--dim', Math.min(0.45, back * 0.12).toFixed(3));
        el.style.setProperty(
          '--fill',
          (reduced ? 0 : 1 - smooth(clamp((x - 0.45) / 0.5))).toFixed(3)
        );
      });

      if (band) {
        const bx = -(((P * W * 2.4 + clock * 24) % unitW) + unitW);
        band.style.transform = `translate3d(${bx.toFixed(1)}px, 0, 0)`;
      }

      if (visible && !reduced) raf = requestAnimationFrame(frame);
      else running = false;
    };

    let running = false;
    let visible = true;
    const wake = () => {
      if (running || !visible) return;
      running = true;
      then = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        visible = e.isIntersecting;
        wake();
      },
      { rootMargin: '100px' }
    );
    io.observe(sec);

    layout();
    const ro = new ResizeObserver(() => {
      layout();
      wake();
    });
    ro.observe(pane);
    document.fonts.ready.then(() => {
      layout();
      wake();
    });
    wake();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
    };
  }, [steps.length]);

  return (
    <section
      ref={section}
      className={`relative ${className}`}
      style={{ height: `calc(${length} * 100svh)` }}
    >
      <div
        ref={panel}
        className="sticky top-0 h-svh overflow-hidden"
        style={
          {
            '--tint': tint,
            '--tint-ink': tintInk,
            '--radius': `${radius}px`,
            '--p': 0,
          } as CSSProperties
        }
      >
        {children}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 overflow-hidden"
        >
          <div
            data-band
            className={`flex w-max whitespace-nowrap will-change-transform ${marqueeClassName}`}
          >
            {[0, 1, 2, 3, 4].map((u) => (
              <span key={u} data-unit={u === 0 ? '' : undefined} className="flex items-center">
                {marquee}
                <span className="mx-[0.35em] inline-block h-[0.16em] w-[0.16em] rounded-full bg-[var(--tint)]" />
              </span>
            ))}
          </div>
        </div>
        <div
          data-deck
          className="pointer-events-none absolute top-1/2 left-1/2 h-0 w-0"
          style={{ perspectiveOrigin: '0 0' }}
          aria-hidden="true"
        >
          {steps.map((step, i) => (
            <div
              key={i}
              data-step
              className="absolute top-0 left-0 will-change-transform [transform-style:preserve-3d]"
              style={{ visibility: 'hidden', transformOrigin: '50% 0%' }}
            >
              <div className="absolute inset-0 [transform-style:preserve-3d]">
                <Strip step={step} k={0} />
              </div>
              <div
                className="absolute inset-0 overflow-hidden border border-[var(--border)] shadow-[0_30px_60px_-30px_rgba(0,0,0,0.45)]"
                style={{ borderRadius: 'var(--radius)', visibility: 'hidden' }}
              >
                <Face step={step} />
              </div>
            </div>
          ))}
        </div>
        <ol className="sr-only">
          {steps.map((s, i) => (
            <li key={i}>{s.label}</li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export default StepStack;
