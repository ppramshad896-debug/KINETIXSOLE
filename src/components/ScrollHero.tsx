import React, { useEffect, useRef, useState } from 'react';
import { ACCENT_TOKENS } from '../config/themeConfig';
import type { AccentColorKey } from '../types';

interface ScrollHeroProps {
  accentColor: AccentColorKey;
  heroScrollVh: number;
  heroMediaUrl: string;
  onShopClick: () => void;
  onStudioClick: () => void;
}

const DEFAULT_HERO_IMAGE = '/src/assets/images/hero_footwear_stage_1796305158516.jpg';

const SCREENS = [
  {
    index: '01 / 03',
    align: 'left' as const,
    eyebrow: 'FOOTWEAR DESIGNED BEFORE THE FIRST STEP',
    lede: 'Anyone can glue a sole.',
    headline: 'Want more?',
    showActions: true,
  },
  {
    index: '02 / 03',
    align: 'right' as const,
    eyebrow: '',
    lede: 'Every pair leaves as a one-off study in motion.',
    headline: 'Unique design',
    showActions: false,
  },
  {
    index: '03 / 03',
    align: 'left' as const,
    eyebrow: '',
    lede: 'Precision geometry. Responsive sole. Built for you.',
    headline: 'Unique you',
    showActions: false,
  },
];

export const ScrollHero: React.FC<ScrollHeroProps> = ({
  accentColor,
  heroScrollVh,
  heroMediaUrl,
  onShopClick,
  onStudioClick,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isStackedMode, setIsStackedMode] = useState(false);

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];
  const clampedVh = Math.max(80, Math.min(260, heroScrollVh || 135));

  useEffect(() => {
    const checkStacked = () => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const narrow = window.innerWidth < 768;
      setIsStackedMode(reduced || narrow);
    };
    checkStacked();
    window.addEventListener('resize', checkStacked);
    return () => window.removeEventListener('resize', checkStacked);
  }, []);

  useEffect(() => {
    if (isStackedMode) return;
    let rafId = 0;

    const handleScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const el = containerRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
        const raw = Math.min(1, Math.max(0, -rect.top / scrollable));
        setScrollProgress(raw);
        if (raw < 0.33) setActiveIndex(0);
        else if (raw < 0.67) setActiveIndex(1);
        else setActiveIndex(2);
      });
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [isStackedMode, clampedVh]);

  const mediaSrc = heroMediaUrl?.trim() || DEFAULT_HERO_IMAGE;
  const isVideo = /\.(mp4|webm|mov)(\?|$)/i.test(mediaSrc);

  if (isStackedMode) {
    return (
      <section className="relative bg-[#07070A] border-b ks-hairline">
        <div className="relative min-h-[70vh] w-full overflow-hidden">
          {isVideo ? (
            <video
              src={mediaSrc}
              autoPlay
              loop
              muted
              playsInline
              className="absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <img
              src={mediaSrc}
              alt="KINETIC SOLE engineered footwear study"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover"
            />
          )}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 55% 45%, rgba(7,7,10,0.12) 0%, rgba(7,7,10,0.72) 72%, rgba(7,7,10,0.94) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#07070A] via-[#07070A]/45 to-transparent"
          />

          <div className="relative z-10 flex flex-col justify-between min-h-[70vh] px-5 pt-20 pb-10">
            <div className="flex items-start justify-between gap-4 border-b ks-hairline pb-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-[#F8F6F3]">KINETIC SOLE</p>
                <p className="text-[11px] uppercase tracking-[0.16em] text-[#9CA3AF] mt-0.5">
                  Custom Footwear House
                </p>
              </div>
              <div className="text-right" style={{ color: accent.hex }}>
                <p className="text-[11px] uppercase tracking-[0.2em]">Austin &amp; Kochi Lab</p>
                <p className="text-[11px] uppercase tracking-[0.16em] opacity-80 mt-0.5">Est. 2026</p>
              </div>
            </div>

            <div className="space-y-12 pt-16">
              {SCREENS.map((screen) => (
                <div key={screen.index} className="border-t ks-hairline pt-6">
                  <div className="flex items-center justify-between mb-3">
                    {screen.eyebrow ? (
                      <span className="text-[10px] uppercase tracking-[0.22em] text-[#9CA3AF]">
                        {screen.eyebrow}
                      </span>
                    ) : (
                      <span />
                    )}
                    <span className="font-metric text-[11px] text-[#9CA3AF]">{screen.index}</span>
                  </div>
                  <p className="text-sm text-[#E5E7EB] mb-2">{screen.lede}</p>
                  <h1 className="font-editorial text-5xl text-[#F8F6F3] mb-5">{screen.headline}</h1>
                  {screen.showActions && (
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={onShopClick}
                        className="ks-btn-sweep px-5 py-2.5 text-xs uppercase tracking-[0.16em] font-medium whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
                        style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                      >
                        Shop Silhouettes
                      </button>
                      <button
                        type="button"
                        onClick={onStudioClick}
                        className="px-5 py-2.5 text-xs uppercase tracking-[0.16em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                      >
                        See the Studio
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const currentScreen = SCREENS[activeIndex];
  const mediaScale = 1 + scrollProgress * 0.06;

  return (
    <section
      ref={containerRef}
      style={{ height: `${clampedVh * 3}vh` }}
      className="relative bg-[#07070A] border-b ks-hairline"
    >
      <div className="sticky top-0 h-screen w-full overflow-hidden">
        {/* Single Replaceable Media Container */}
        <div
          className="absolute inset-0 transition-transform duration-300 ease-out will-change-transform"
          style={{ transform: `scale(${mediaScale})` }}
        >
          {isVideo ? (
            <video
              src={mediaSrc}
              autoPlay
              loop
              muted
              playsInline
              className="h-full w-full object-cover"
            />
          ) : (
            <img
              src={mediaSrc}
              alt="KINETIC SOLE engineered footwear study"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          )}
        </div>

        {/* Radial Vignette */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 52% 46%, rgba(7,7,10,0.08) 10%, rgba(7,7,10,0.68) 68%, rgba(7,7,10,0.95) 100%)',
          }}
        />
        {/* Bottom-Up Directional Scrim */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none bg-gradient-to-t from-[#07070A] via-[#07070A]/45 to-transparent"
        />

        {/* Pinned Editorial Frame Overlay */}
        <div className="relative z-10 h-full max-w-[1440px] mx-auto px-8 lg:px-14 pt-24 pb-12 flex flex-col justify-between">
          {/* Top Bar Annotations inside Hero Stage */}
          <div className="flex items-start justify-between gap-8 border-t ks-hairline pt-5">
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#F8F6F3]">
                KINETIC SOLE
              </p>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#9CA3AF] mt-1">
                Custom Footwear House
              </p>
            </div>
            <div className="text-right" style={{ color: accent.hex }}>
              <p className="text-[11px] uppercase tracking-[0.22em]">Austin &amp; Kochi Lab</p>
              <p className="text-[11px] uppercase tracking-[0.18em] opacity-80 mt-1">Est. 2026</p>
            </div>
          </div>

          {/* Active Screen Content (positioned below focal center so shoe silhouette stays unobstructed) */}
          <div className="flex items-end justify-between gap-12 pb-2">
            <div
              className={`w-full flex ${
                currentScreen.align === 'right' ? 'justify-end text-right' : 'justify-start text-left'
              }`}
            >
              <div className="max-w-xl transition-opacity duration-500">
                {currentScreen.eyebrow && (
                  <p className="text-[11px] uppercase tracking-[0.24em] text-[#9CA3AF] mb-4">
                    {currentScreen.eyebrow}
                  </p>
                )}
                <p className="text-base md:text-lg text-[#E5E7EB] font-light mb-3">
                  {currentScreen.lede}
                </p>
                <h1 className="font-editorial text-6xl lg:text-8xl text-[#F8F6F3] mb-7">
                  {currentScreen.headline}
                </h1>
                {currentScreen.showActions && (
                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={onShopClick}
                      className="ks-btn-sweep px-6 py-3 text-[11px] uppercase tracking-[0.2em] font-medium whitespace-nowrap shrink-0 transition-opacity hover:opacity-95 cursor-pointer"
                      style={{ backgroundColor: '#F8F6F3', color: '#07070A' }}
                    >
                      Shop Silhouettes
                    </button>
                    <button
                      type="button"
                      onClick={onStudioClick}
                      className="px-6 py-3 text-[11px] uppercase tracking-[0.2em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      See the Studio
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom-right Counter */}
            <div className="shrink-0 flex flex-col items-end gap-3">
              <div className="flex items-center gap-1.5">
                {SCREENS.map((s, idx) => (
                  <span
                    key={s.index}
                    className="h-[2px] transition-all duration-300"
                    style={{
                      width: idx === activeIndex ? '24px' : '8px',
                      backgroundColor: idx === activeIndex ? accent.hex : 'rgba(248,246,243,0.22)',
                    }}
                  />
                ))}
              </div>
              <span className="font-metric text-xs tracking-[0.2em] text-[#F8F6F3]">
                {currentScreen.index}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
