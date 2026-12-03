import React, { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Phone } from 'lucide-react';
import { ACCENT_TOKENS } from '../config/themeConfig';
import type { AccentColorKey } from '../types';

interface StudioSectionProps {
  accentColor: AccentColorKey;
  onStartBuild: () => void;
}

export const StudioSection: React.FC<StudioSectionProps> = ({ accentColor, onStartBuild }) => {
  const sectionRef = useRef<HTMLElement>(null);
  const [revealed, setRevealed] = useState(true);
  const [showCallSheet, setShowCallSheet] = useState(false);

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  useEffect(() => {
    const el = sectionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Script-only progressive reveal so content stays visible if scripts fail
    setRevealed(false);
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <section
      id="studio"
      ref={sectionRef}
      className="relative overflow-hidden bg-[#05070F] border-b ks-hairline py-24 md:py-32"
    >
      {/* Two large soft blurred drifting ambient shapes */}
      <div
        aria-hidden="true"
        className="ks-drift-a pointer-events-none absolute -top-24 -left-24 h-[420px] w-[420px] rounded-full blur-[120px] opacity-30"
        style={{ backgroundColor: accent.hex }}
      />
      <div
        aria-hidden="true"
        className="ks-drift-b pointer-events-none absolute -bottom-24 right-8 h-[380px] w-[380px] rounded-full blur-[130px] opacity-25"
        style={{ backgroundColor: '#222845' }}
      />

      {/* Two thin vertical light streaks with rare fluorescent flicker */}
      <div
        aria-hidden="true"
        className="ks-streak-a pointer-events-none absolute top-0 left-[22%] h-full w-px"
        style={{
          background: `linear-gradient(to bottom, transparent, ${accent.hex}, transparent)`,
        }}
      />
      <div
        aria-hidden="true"
        className="ks-streak-b pointer-events-none absolute top-0 right-[18%] h-full w-px"
        style={{
          background: 'linear-gradient(to bottom, transparent, rgba(248,246,243,0.45), transparent)',
        }}
      />

      <div
        className={`relative z-10 max-w-[1440px] mx-auto px-6 md:px-14 transition-all duration-700 ${
          revealed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
        }`}
      >
        <div className="flex flex-col items-end text-right border-b ks-hairline pb-12 mb-14">
          <p className="text-[11px] uppercase tracking-[0.24em] text-[#9CA3AF] mb-4">
            The studio
          </p>
          <h2 className="font-editorial ks-sheen-title text-5xl sm:text-6xl lg:text-[6.2rem] max-w-4xl">
            Get your unique experience
          </h2>
        </div>

        {/* Two Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          {/* Left Column: Copy + Actions + Craftsmanship Frame */}
          <div className="lg:col-span-7 flex flex-col justify-between gap-10">
            <div className="space-y-6">
              <p className="text-lg md:text-xl text-[#F8F6F3] leading-relaxed max-w-2xl font-light">
                We reject template blanks, glued-on graphics, and anonymous batch runs. Every
                KINETIC SOLE silhouette is patterned from custom anatomical lasts, multi-density
                midsole molds, and milled carbon torsion geometry before a single stitch is pulled.
              </p>
              <p className="text-sm text-[#9CA3AF] leading-relaxed max-w-xl">
                Our Austin engineering house and Kochi material studio collaborate directly on
                load-response tuning, abrasion-resistant compounds, and numbered bespoke builds.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={onStartBuild}
                  className="ks-btn-sweep inline-flex items-center gap-2 px-6 py-3 text-[11px] uppercase tracking-[0.2em] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                >
                  Start a build
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowCallSheet((v) => !v)}
                  className="inline-flex items-center gap-2 px-6 py-3 text-[11px] uppercase tracking-[0.2em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Call the studio
                </button>
              </div>

              {showCallSheet && (
                <div className="border ks-hairline bg-[#07070A]/90 p-5 max-w-md">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF] mb-2">
                    Studio Direct Desk
                  </p>
                  <p className="font-metric text-base text-[#F8F6F3] mb-1">+1 (512) 555-0194</p>
                  <p className="text-xs text-[#9CA3AF]">
                    Direct fittings, sole spec consultations, and order concierge · kinetixsole.store@gmail.com
                  </p>
                </div>
              )}
            </div>

            <div className="border ks-hairline bg-[#07070A] overflow-hidden">
              <img
                src="/src/assets/images/studio_atelier_craft_1796305158714.jpg"
                alt="KINETIC SOLE footwear last molds and carbon sole fabrication bench"
                referrerPolicy="no-referrer"
                className="w-full h-72 md:h-80 object-cover"
              />
              <div className="px-5 py-3 border-t ks-hairline flex items-center justify-between text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                <span>Lasting Bench &amp; Carbon Layup</span>
                <span className="font-metric text-[#F8F6F3]">01 / ATELIER</span>
              </div>
            </div>
          </div>

          {/* Right Column: Hairline-Ruled Definitions + Sole Study */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-8">
            <dl className="divide-y divide-[rgba(248,246,243,0.14)] border-t border-b ks-hairline">
              <div className="py-6 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                <dt className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF]">Address</dt>
                <dd className="text-sm md:text-base text-[#F8F6F3] sm:text-right">
                  1104 East Sixth Street, Austin, TX 78702
                </dd>
              </div>
              <div className="py-6 flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                <dt className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF]">Hours</dt>
                <dd className="text-sm md:text-base text-[#F8F6F3] sm:text-right">
                  Tuesday to Saturday, 10 till 7
                </dd>
              </div>
            </dl>

            <div className="border ks-hairline bg-[#07070A] overflow-hidden flex-1 flex flex-col">
              <img
                src="/src/assets/images/sole_geometry_study_1796305158439.jpg"
                alt="Multi-density outsole geometry and brushed titanium torsion shank"
                referrerPolicy="no-referrer"
                className="w-full flex-1 min-h-[240px] object-cover"
              />
              <div className="px-5 py-3 border-t ks-hairline flex items-center justify-between text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF]">
                <span>Ti-Shank &amp; Outsole Cross-Section</span>
                <span className="font-metric text-[#F8F6F3]">02 / SOLE</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
