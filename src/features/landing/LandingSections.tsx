import { useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Cpu,
  GitBranch,
  Layers,
  Radar,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { SectionHeader } from '@/components/shared/SectionHeader';
import { StepStack, type Step } from '@/components/ui/StepStack';
import StackingCards, { StackingCardItem } from '@/components/ui/StackingCards';
import HalftoneWordmarkFooter from '@/components/ui/halftone-wordmark-footer';
import { TiltCard } from '@/components/ui/be-ui-tilt-card';
import { useTheme } from '@/hooks/useTheme';
import platform1 from '@/assets/platform-1.jpg';
import platform2 from '@/assets/platform-2.jpg';
import platform3 from '@/assets/platform-3.jpg';
import platform4 from '@/assets/platform-4.jpg';
import platform5 from '@/assets/platform-5.jpg';
import platform6 from '@/assets/platform-6.jpg';

gsap.registerPlugin(ScrollTrigger);

interface LandingSectionsProps {
  onOpenJoin: () => void;
}

const HOW_IT_WORKS_STEPS = [
  {
    step: '01',
    title: 'Discover resources.',
    description:
      'Industrial facilities catalog residual streams, off-spec batches, and structural by-products with standardized material metadata.',
  },
  {
    step: '02',
    title: 'Identify compatible applications.',
    description:
      'Compatibility models evaluate physical, chemical, and dimensional properties against regional manufacturing requirements.',
  },
  {
    step: '03',
    title: 'Connect and exchange.',
    description:
      'Verified counterparties coordinate logistics, quality sign-off, and documented transfer within a single traceable ledger.',
  },
];

const PLATFORM_CAPABILITIES = [
  {
    icon: Boxes,
    image: platform1,
    title: 'Industrial Marketplace',
    description: 'Structured discovery of available secondary materials, surplus stock, and recurring by-product streams.',
  },
  {
    icon: Layers,
    image: platform2,
    title: 'Material Inventory',
    description: 'Live facility-level cataloging of volume, grade, moisture, particle size, and availability windows.',
  },
  {
    icon: Cpu,
    image: platform3,
    title: 'AI Compatibility',
    description: 'Property-to-process matching that surfaces non-obvious reuse pathways across adjacent sectors.',
  },
  {
    icon: ShieldCheck,
    image: platform4,
    title: 'Material Verification',
    description: 'Standardized assay documentation, batch certification, and pre-transfer quality checkpoints.',
  },
  {
    icon: Radar,
    image: platform5,
    title: 'Alternative Reuse Discovery',
    description: 'Cross-industry substitution mapping when primary recycling routes are unavailable or uneconomical.',
  },
  {
    icon: GitBranch,
    image: platform6,
    title: 'Traceability',
    description: 'End-to-end chain-of-custody records from generator gate to receiving facility integration.',
  },
];

const RELOOP_STEPS: Step[] = HOW_IT_WORKS_STEPS.map((s, i) => ({
  label: `Step ${s.step} of ${HOW_IT_WORKS_STEPS.length}: ${s.title} ${s.description}`,
  content: (
    <div className="h-full w-full bg-[var(--step-bg,var(--surface))] text-[var(--step-ink,var(--text-primary))] [container-type:size]">
      <div className="flex h-full flex-col px-[8cqw] pt-[10cqw] pb-[8cqw]">
        <span className="font-mono-tech text-[26cqw] leading-[0.82] font-light tracking-[-0.06em] text-[var(--step-accent,var(--accent))]">
          {s.step}
        </span>
        <span className="mt-auto font-display text-[8cqw] leading-[1.05] font-semibold tracking-[-0.03em]">
          {s.title}
        </span>
        <span className="mt-[3cqw] text-[4.3cqw] leading-[1.4] text-[var(--step-mute,var(--text-secondary))]">
          {s.description}
        </span>
        <span className="mt-[6cqw] flex gap-[1.6cqw]">
          {HOW_IT_WORKS_STEPS.map((_, j) => (
            <span
              key={j}
              className="h-[1.1cqw] flex-1 rounded-full"
              style={{
                background:
                  j <= i
                    ? 'var(--step-accent, var(--accent))'
                    : 'var(--step-track, var(--border))',
              }}
            />
          ))}
        </span>
      </div>
    </div>
  ),
}));

const INTELLIGENCE_PRESETS = [
  {
    id: 'silica',
    label: 'Silica Sand',
    target: 'Precast Concrete & Paver Mfg',
    score: 96,
    metrics: [
      { name: 'Physical & Dimensional Spec', value: '52 AFS · <2% moisture', pct: 96, status: 'Evaluated' },
      { name: 'Chemical Composition & Purity', value: '96.4% SiO2', pct: 98, status: 'Verified' },
      { name: 'Receiving Process Tolerance', value: '45–60 AFS window', pct: 94, status: 'Compatible' },
    ],
  },
  {
    id: 'aluminium',
    label: '6061 Aluminium',
    target: 'Secondary Alloy Ingot Casting',
    score: 93,
    metrics: [
      { name: 'Physical & Dimensional Spec', value: 'Segregated turnings', pct: 92, status: 'Evaluated' },
      { name: 'Chemical Composition & Purity', value: '6xxx series alloy', pct: 95, status: 'Verified' },
      { name: 'Receiving Process Tolerance', value: '<1.2% residual fluid', pct: 91, status: 'Compatible' },
    ],
  },
  {
    id: 'hdpe',
    label: 'HDPE Purge',
    target: 'Industrial Conduit Extrusion',
    score: 89,
    metrics: [
      { name: 'Physical & Dimensional Spec', value: 'Unfilled natural', pct: 90, status: 'Evaluated' },
      { name: 'Chemical Composition & Purity', value: 'MFI 0.35 g/10min', pct: 88, status: 'Verified' },
      { name: 'Receiving Process Tolerance', value: '190–220 °C melt', pct: 89, status: 'Compatible' },
    ],
  },
];

export default function LandingSections({ onOpenJoin }: LandingSectionsProps) {
  const sectionsRef = useRef<HTMLDivElement | null>(null);
  const { resolvedTheme } = useTheme();
  const [activePreset, setActivePreset] = useState(0);
  const currentIntel = INTELLIGENCE_PRESETS[activePreset];

  useGSAP(
    () => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) return;

      gsap.utils.toArray<HTMLElement>('.reveal-section').forEach((section) => {
        gsap.from(section, {
          y: 48,
          opacity: 0,
          duration: 0.9,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: section,
            start: 'top 85%',
            once: true,
          },
        });
      });

      // Continuous parallax depth layers from Problem section through Footer
      gsap.utils.toArray<HTMLElement>('.parallax-slow').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 40 },
          {
            y: -40,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.6,
            },
          }
        );
      });

      gsap.utils.toArray<HTMLElement>('.parallax-fast').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 70 },
          {
            y: -70,
            ease: 'none',
            scrollTrigger: {
              trigger: el,
              start: 'top bottom',
              end: 'bottom top',
              scrub: 0.6,
            },
          }
        );
      });
    },
    { scope: sectionsRef }
  );

  return (
    <div ref={sectionsRef} className="relative z-10 bg-[var(--background)] border-t border-[var(--border)]">
      {/* SECTION 1: THE PROBLEM */}
      <section id="problem" className="reveal-section mx-auto max-w-7xl px-4 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-start">
          <div className="parallax-slow lg:col-span-5">
            <span className="font-mono-tech text-xs uppercase tracking-[0.18em] text-[var(--accent)]">
              01 / The Problem
            </span>
            <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
              INDUSTRIAL VALUE SHOULDN&apos;T END AT THE FACTORY GATE.
            </h2>
          </div>
          <div className="parallax-fast space-y-6 text-base text-[var(--text-secondary)] lg:col-span-7 lg:pl-8">
            <p className="text-lg text-[var(--text-primary)] leading-relaxed">
              Across industrial clusters, usable metals, mineral fines, polymers, and process
              by-products leave facilities every day—not because they lack utility, but because
              the surrounding ecosystem cannot see them.
            </p>
            <div className="grid gap-6 border-t border-[var(--border)] pt-6 sm:grid-cols-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Material Loss
                </h3>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  High-grade residuals are downcycled or landfilled when secondary specifications are undocumented.
                </p>
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Fragmented Chains
                </h3>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  Informal brokers and disconnected spreadsheets prevent reliable, repeatable industrial sourcing.
                </p>
              </div>
              <div>
                <h3 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Zero Visibility
                </h3>
                <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
                  Receiving industries lack real-time insight into what is available within regional transport range.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: HOW RELOOP WORKS (Interactive 3D StepStack Deck) */}
      <div id="how-it-works" className="border-t border-[var(--border)] bg-[var(--surface-tertiary)]">
        <StepStack
          steps={RELOOP_STEPS}
          marquee="How ReLoop Works"
          length={3.6}
          tint="var(--accent)"
          tintInk="var(--text-on-accent)"
          curl={110}
          bounce={0.5}
          marqueeClassName="font-display text-[clamp(4.5rem,12vw,11rem)] leading-none font-light tracking-[-0.04em] text-[var(--text-primary)]/15"
        >
          <div className="absolute inset-0 bg-[var(--surface-tertiary)]" />
          <div
            className="pointer-events-none absolute inset-x-[-20%] bottom-0 h-[70svh]"
            style={{
              background:
                'radial-gradient(50% 60% at 50% 100%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 80%)',
            }}
          />
          <div className="relative z-10 mx-auto max-w-7xl px-4 pt-20 sm:px-8">
            <span className="font-mono-tech text-xs uppercase tracking-[0.18em] text-[var(--accent)]">
              02 / Process
            </span>
          </div>
        </StepStack>
      </div>

      {/* SECTION 3: THE PLATFORM (Sticky StackingCards) */}
      <section id="platform" className="border-t border-[var(--border)]">
        <div className="mx-auto max-w-7xl px-4 pt-24 pb-32 sm:px-8 sm:pt-32">
          <SectionHeader
            index="03 / Platform"
            title="INFRASTRUCTURE FOR CIRCULAR EXCHANGE"
            subtitle="Six integrated modules designed for industrial operations teams."
          />

          <StackingCards
            totalCards={PLATFORM_CAPABILITIES.length}
            scaleMultiplier={0.035}
            className="mt-12 space-y-8 pb-24"
          >
            {PLATFORM_CAPABILITIES.map((cap, index) => {
              const Icon = cap.icon;
              return (
                <StackingCardItem key={cap.title} index={index}>
                  <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-7 shadow-[var(--shadow-md)] sm:p-10">
                    <img
                      src={cap.image}
                      alt={cap.title}
                      loading="lazy"
                      className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right"
                    />
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--surface)] via-[var(--surface)]/85 to-[var(--surface)]/10"
                    />

                    <div className="relative z-10 flex items-start justify-between gap-4">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]/85 backdrop-blur-sm text-[var(--accent)]">
                        <Icon className="h-6 w-6" />
                      </div>
                      <span className="rounded-full border border-[var(--border)] bg-[var(--surface)]/80 px-3 py-1 font-mono-tech text-xs uppercase tracking-[0.16em] text-[var(--text-primary)] backdrop-blur-sm">
                        MODULE {String(index + 1).padStart(2, '0')} / 06
                      </span>
                    </div>

                    <div className="relative z-10 max-w-xl">
                      <h3 className="font-display text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                        {cap.title}
                      </h3>
                      <p className="mt-3 text-sm text-[var(--text-secondary)] sm:text-base leading-relaxed">
                        {cap.description}
                      </p>
                    </div>
                  </div>
                </StackingCardItem>
              );
            })}
          </StackingCards>
        </div>
      </section>

      {/* SECTION 4: INTELLIGENCE */}
      <section id="intelligence" className="reveal-section border-t border-[var(--border)] bg-[var(--surface-tertiary)]/55">
        <div className="mx-auto max-w-7xl px-4 py-24 sm:px-8 sm:py-32">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="parallax-slow lg:col-span-6">
              <span className="font-mono-tech text-xs uppercase tracking-[0.18em] text-[var(--accent)]">
                04 / Intelligence
              </span>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
                BEYOND FINDING MATERIALS. FINDING{' '}
                <span className="font-serif-editorial italic font-normal text-[var(--accent)]">
                  POSSIBILITIES.
                </span>
              </h2>
              <p className="mt-4 text-base text-[var(--text-secondary)] leading-relaxed">
                ReLoop evaluates material properties—composition, thermal tolerance, particle
                distribution, and purity—against receiving-industry process tolerances to surface
                viable secondary applications.
              </p>
              <div className="mt-8 space-y-3 border-t border-[var(--border)] pt-6">
                {[
                  { code: '01', text: 'Property-to-specification compatibility scoring' },
                  { code: '02', text: 'Pre-transfer contamination & handling threshold checks' },
                  { code: '03', text: 'Alternative reuse pathways when primary routes saturate' },
                ].map((item) => (
                  <div key={item.code} className="flex items-center gap-3 text-sm text-[var(--text-primary)]">
                    <span className="font-mono-tech text-xs text-[var(--accent)]">{item.code}</span>
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                    <span>{item.text}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Interactive Compatibility Evaluation Matrix */}
            <div className="parallax-slow lg:col-span-6">
              <TiltCard className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-[var(--shadow-lg)] sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
                  <div>
                    <span className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                      Illustrative Evaluation Matrix
                    </span>
                    <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                      Target: <strong className="text-[var(--text-primary)]">{currentIntel.target}</strong>
                    </p>
                  </div>
                  <div className="flex items-baseline gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-tertiary)] px-3.5 py-1">
                    <span className="font-display text-lg font-bold text-[var(--accent)]">
                      {currentIntel.score}%
                    </span>
                    <span className="font-mono-tech text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                      Match
                    </span>
                  </div>
                </div>

                {/* Material Stream Selector */}
                <div className="mt-4 flex flex-wrap gap-2">
                  {INTELLIGENCE_PRESETS.map((preset, idx) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setActivePreset(idx)}
                      className={`rounded-full px-3 py-1 font-mono-tech text-[11px] uppercase tracking-wider transition-colors cursor-pointer ${
                        idx === activePreset
                          ? 'bg-[var(--accent)] text-[var(--text-on-accent)]'
                          : 'border border-[var(--border)] bg-[var(--surface-tertiary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {/* Evaluated Property Rows */}
                <div className="mt-5 space-y-3.5">
                  {currentIntel.metrics.map((row) => (
                    <div
                      key={row.name}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-tertiary)]/75 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-medium text-[var(--text-primary)]">
                            {row.name}
                          </span>
                          <p className="font-mono-tech text-[11px] text-[var(--text-secondary)]">
                            {row.value}
                          </p>
                        </div>
                        <Badge variant="accent">{row.status}</Badge>
                      </div>
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--border)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </TiltCard>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5: BELAGAVI NETWORK */}
      <section id="impact" className="reveal-section border-t border-[var(--border)]">
        <div className="mx-auto max-w-7xl px-4 py-24 sm:px-8 sm:py-32">
          <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
            <div className="parallax-slow lg:col-span-6">
              <TiltCard className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-8">
                <svg
                  viewBox="0 0 420 260"
                  className="h-auto w-full text-[var(--accent)]"
                  fill="none"
                  aria-label="Illustrative regional industrial network diagram"
                >
                  <line x1="80" y1="70" x2="210" y2="130" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
                  <line x1="340" y1="65" x2="210" y2="130" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
                  <line x1="95" y1="200" x2="210" y2="130" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
                  <line x1="330" y1="195" x2="210" y2="130" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
                  <circle cx="210" cy="130" r="26" fill="var(--accent)" />
                  <circle cx="80" cy="70" r="14" fill="var(--surface-secondary)" stroke="currentColor" strokeWidth="1.5" />
                  <circle cx="340" cy="65" r="14" fill="var(--surface-secondary)" stroke="currentColor" strokeWidth="1.5" />
                  <circle cx="95" cy="200" r="14" fill="var(--surface-secondary)" stroke="currentColor" strokeWidth="1.5" />
                  <circle cx="330" cy="195" r="14" fill="var(--surface-secondary)" stroke="currentColor" strokeWidth="1.5" />
                  <text x="210" y="134" textAnchor="middle" fill="var(--text-on-accent)" fontSize="10" fontFamily="var(--font-mono)">
                    RELOOP
                  </text>
                </svg>
                <p className="mt-4 text-center font-mono-tech text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Illustrative Regional Topology · Belagavi Industrial Cluster
                </p>
              </TiltCard>
            </div>

            <div className="parallax-slow lg:col-span-6">
              <span className="font-mono-tech text-xs uppercase tracking-[0.18em] text-[var(--accent)]">
                05 / Belagavi Network
              </span>
              <h2 className="mt-4 font-display text-3xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-5xl">
                A REGIONAL INDUSTRIAL RESOURCE NETWORK.
              </h2>
              <p className="mt-4 text-base text-[var(--text-secondary)] leading-relaxed">
                Designed around Belagavi&apos;s manufacturing, foundry, and processing corridors,
                ReLoop connects local material generators with nearby receiving industries—reducing
                haulage distance and keeping material value within the regional economy.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 6: FINAL CTA */}
      <section id="about" className="reveal-section border-t border-[var(--border)] bg-[var(--surface-tertiary)]/55">
        <div className="mx-auto max-w-7xl px-4 py-24 text-center sm:px-8 sm:py-32">
          <span className="font-mono-tech text-xs uppercase tracking-[0.18em] text-[var(--accent)]">
            06 / Close The Loop
          </span>
          <h2 className="mx-auto mt-4 max-w-3xl font-display text-4xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-6xl">
            CLOSE THE LOOP.
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base text-[var(--text-secondary)] sm:text-lg">
            Make industrial resources visible, discoverable and useful again.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button variant="primary" size="lg" onClick={onOpenJoin}>
              Join the Network
              <ArrowUpRight className="h-4 w-4" />
            </Button>
            <a href="#platform">
              <Button variant="outline" size="lg">
                Explore the Platform
              </Button>
            </a>
          </div>
        </div>
      </section>

      {/* FOOTER: Interactive Halftone Wordmark */}
      <div className="border-t border-[var(--border)]">
        <HalftoneWordmarkFooter
          wordmark="reloop"
          label="ReLoop Belagavi"
          meta="©2026 · Architectural Circularity"
          palette={
            resolvedTheme === 'dark'
              ? { background: '#171C19', ink: '#F0F0E9', warm: '#A6B9A5' }
              : { background: '#F3F2EC', ink: '#252B28', warm: '#294638' }
          }
          columns={[
            {
              title: 'Platform',
              links: [
                { label: 'Marketplace', href: '#platform' },
                { label: 'How it works', href: '#how-it-works' },
                { label: 'Intelligence', href: '#intelligence' },
              ],
            },
            {
              title: 'Organization',
              links: [
                { label: 'Belagavi Network', href: '#impact' },
                { label: 'About', href: '#about' },
                { label: 'Legal', href: '#top' },
              ],
            },
            {
              title: 'Connect',
              links: [
                { label: 'Network Portal', href: '/login' },
                { label: 'Join Network', href: '/sign-up' },
              ],
            },
          ]}
        />
      </div>
    </div>
  );
}
