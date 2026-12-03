import React, { useState } from 'react';
import { ACCENT_TOKENS } from '../config/themeConfig';
import type { AccentColorKey } from '../types';

interface EditorialFooterProps {
  accentColor: AccentColorKey;
  privacyPolicy: string;
}

export const EditorialFooter: React.FC<EditorialFooterProps> = ({
  accentColor,
  privacyPolicy,
}) => {
  const [policyExpanded, setPolicyExpanded] = useState(false);
  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  return (
    <>
      {/* Privacy & Policy Section on Storefront */}
      <section id="privacy" className="bg-[#07070A] border-b ks-hairline py-16 md:py-20">
        <div className="max-w-[1440px] mx-auto px-6 md:px-14">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b ks-hairline mb-8">
            <div>
              <p className="text-[11px] uppercase tracking-[0.22em] text-[#9CA3AF] mb-2">
                Legal &amp; Craft Standards
              </p>
              <h2 className="font-editorial text-3xl md:text-5xl text-[#F8F6F3]">
                Privacy &amp; Policy
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setPolicyExpanded((v) => !v)}
              className="px-4 py-2 text-[11px] uppercase tracking-[0.18em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 transition-colors cursor-pointer self-start md:self-auto"
            >
              {policyExpanded ? 'Collapse Policy' : 'Read Full Policy'}
            </button>
          </div>

          <div className="text-sm text-[#9CA3AF] leading-relaxed max-w-4xl whitespace-pre-line">
            {policyExpanded ? privacyPolicy : privacyPolicy.slice(0, 420) + (privacyPolicy.length > 420 ? '...' : '')}
          </div>
        </div>
      </section>

      {/* Monumental Editorial Footer */}
      <footer className="relative overflow-hidden bg-[#05070F] pt-20 pb-10">
        {/* Soft Ambient Glow behind wordmark */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/3 h-64 w-[72%] rounded-full blur-[120px] opacity-25"
          style={{ backgroundColor: accent.hex }}
        />

        <div className="relative z-10 max-w-[1440px] mx-auto px-6 md:px-14">
          <div className="py-8 md:py-14 overflow-hidden">
            <p className="font-editorial text-[14vw] sm:text-[13.5vw] xl:text-[12.2rem] leading-[0.88] tracking-[-0.02em] text-[#F8F6F3] text-center select-none whitespace-nowrap">
              KINETIC SOLE
            </p>
          </div>

          <div className="border-t ks-hairline pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] uppercase tracking-[0.2em] text-[#9CA3AF]">
            <div className="flex items-center gap-4">
              <a
                href="https://instagram.com"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F8F6F3] transition-colors"
              >
                Instagram
              </a>
              <span aria-hidden="true">|</span>
              <a
                href="https://pinterest.com"
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#F8F6F3] transition-colors"
              >
                Pinterest
              </a>
            </div>
            <div>Austin, Texas 2026</div>
          </div>
        </div>
      </footer>
    </>
  );
};
