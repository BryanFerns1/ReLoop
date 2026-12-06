import { useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import { ArrowDown, ArrowUpRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { TiltCard } from '@/components/ui/be-ui-tilt-card';

gsap.registerPlugin(ScrollTrigger);

interface HeroAndStoryProps {
  onOpenJoin: () => void;
}

const STORY_BEATS = [
  {
    index: '01 / ORIGIN',
    headline: 'IT STARTS WITH WHAT WE LEAVE BEHIND.',
    caption:
      'Every industrial process generates residual streams—often treated as waste before their potential is measured.',
  },
  {
    index: '02 / POTENTIAL',
    headline: 'BUT MATERIALS ARE MORE THAN THEIR FIRST PURPOSE.',
    caption:
      'Composition, grade, and volume hold latent value for adjacent manufacturing and construction.',
  },
  {
    index: '03 / CONVERGENCE',
    headline: 'THE RIGHT CONNECTION CHANGES EVERYTHING.',
    caption:
      'Matching verified material properties with real-time regional demand turns disposal into supply.',
  },
  {
    index: '04 / ECOSYSTEM',
    headline: 'AN ENTIRE INDUSTRIAL ECOSYSTEM. CONNECTED.',
    caption:
      'A continuous circular network across Belagavi—built for visibility, traceability, and exchange.',
  },
];

export function HeroAndStory({ onOpenJoin }: HeroAndStoryProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useGSAP(
    () => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) return;

      gsap.from('.hero-stagger', {
        y: 24,
        opacity: 0,
        duration: 0.85,
        stagger: 0.1,
        ease: 'power3.out',
      });

      gsap.utils.toArray<HTMLElement>('.story-beat-row').forEach((row) => {
        const leftEl = row.querySelector('.story-from-left');
        const rightEl = row.querySelector('.story-from-right');

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: row,
            start: 'top 80%',
            end: 'top 35%',
            scrub: 0.8,
          },
        });

        if (leftEl) {
          tl.fromTo(
            leftEl,
            { x: -72, opacity: 0 },
            { x: 0, opacity: 1, ease: 'power3.out', duration: 1 },
            0
          );
        }

        if (rightEl) {
          tl.fromTo(
            rightEl,
            { x: 72, opacity: 0 },
            { x: 0, opacity: 1, ease: 'power3.out', duration: 1 },
            0
          );
        }
      });
    },
    { scope: containerRef }
  );

  return (
    <div id="hero-story-track" ref={containerRef} className="relative z-10">
      {/* First Viewport: Centered, High-Contrast Liquid Glass Hero */}
      <section className="flex min-h-screen flex-col items-center justify-between px-4 pb-10 pt-28 sm:px-8">
        <div className="mx-auto flex w-full max-w-4xl flex-1 items-center justify-center">
          <TiltCard className="liquid-glass w-full rounded-3xl px-6 py-10 text-center sm:px-12 sm:py-14">
            <p className="hero-stagger font-mono-tech text-xs uppercase tracking-[0.2em] text-[var(--accent)]">
              ReLoop Belagavi · Industrial Circularity
            </p>
            <h1 className="hero-stagger mt-4 font-display text-4xl font-extrabold leading-[1.02] tracking-tight text-[var(--text-primary)] sm:text-6xl">
              EVERYTHING HAS ANOTHER LIFE.
            </h1>
            <p className="hero-stagger mx-auto mt-5 max-w-2xl font-serif-editorial text-xl italic leading-snug text-[var(--text-primary)] sm:text-2xl">
              Connecting industrial resources with the industries that can give them another purpose.
            </p>
            <p className="hero-stagger mx-auto mt-3 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
              Built for Belagavi&apos;s manufacturing and processing corridors—turning residual
              streams into verified, traceable secondary supply.
            </p>
            <div className="hero-stagger mt-8 flex flex-wrap items-center justify-center gap-3">
              <a href="#problem">
                <Button variant="primary" size="lg">
                  Explore ReLoop
                  <ArrowUpRight className="h-4 w-4" />
                </Button>
              </a>
              <Button variant="outline" size="lg" onClick={onOpenJoin}>
                Join the Network
              </Button>
            </div>
          </TiltCard>
        </div>

        {/* Minimal Scroll Indicator */}
        <div className="mx-auto flex w-full max-w-7xl items-center justify-center">
          <a
            href="#story-01"
            className="liquid-glass inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[var(--text-primary)] transition-transform hover:scale-[1.02]"
          >
            <span>Scroll to explore</span>
            <ArrowDown className="h-3.5 w-3.5 animate-bounce" />
          </a>
        </div>
      </section>

      {/* Scroll Storytelling Beats: Simultaneous Left & Right Reveals */}
      <div className="mx-auto max-w-7xl px-4 sm:px-8 overflow-x-hidden">
        {STORY_BEATS.map((beat, idx) => (
          <div
            key={beat.index}
            id={idx === 0 ? 'story-01' : undefined}
            className="story-beat-row flex min-h-[85vh] items-center py-24"
          >
            <div className="grid w-full items-stretch gap-8 md:grid-cols-12">
              <TiltCard className="story-from-left liquid-glass md:col-span-6 flex min-h-[220px] flex-col justify-center rounded-3xl p-8 sm:p-12">
                <span className="font-mono-tech text-xs uppercase tracking-[0.18em] text-[var(--accent)]">
                  {beat.index}
                </span>
                <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-5xl">
                  {beat.headline}
                </h2>
              </TiltCard>

              <TiltCard className="story-from-right liquid-glass md:col-span-6 flex min-h-[220px] flex-col justify-center rounded-3xl p-8 sm:p-12">
                <p className="text-base text-[var(--text-primary)] sm:text-xl leading-relaxed">
                  {beat.caption}
                </p>
              </TiltCard>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
