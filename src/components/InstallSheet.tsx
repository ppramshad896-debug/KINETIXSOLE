import React, { useState } from 'react';
import { Check, Copy, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { ACCENT_TOKENS } from '../config/themeConfig';
import type { AccentColorKey } from '../types';

interface InstallSheetProps {
  isOpen: boolean;
  isIOS: boolean;
  isInAppBrowser: boolean;
  accentColor: AccentColorKey;
  onClose: () => void;
}

export const InstallSheet: React.FC<InstallSheetProps> = ({
  isOpen,
  isIOS,
  isInAppBrowser,
  accentColor,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);
  if (!isOpen) return null;

  const accent = ACCENT_TOKENS[accentColor] || ACCENT_TOKENS['pale-blue'];

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-end sm:items-center justify-center p-4">
      <div className="w-full max-w-md border ks-hairline bg-[#07070A] text-[#F8F6F3]">
        <div className="flex items-center justify-between px-6 py-4 border-b ks-hairline">
          <div className="flex items-center gap-2">
            <Smartphone className="w-4 h-4" style={{ color: accent.hex }} />
            <span className="text-[11px] uppercase tracking-[0.2em] text-[#F8F6F3]">
              Install KINETIC SOLE
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close install instructions"
            className="h-8 w-8 flex items-center justify-center border ks-hairline text-[#9CA3AF] hover:text-[#F8F6F3] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 text-sm">
          {isInAppBrowser && (
            <div className="border ks-hairline bg-[#05070F] p-4 space-y-2">
              <p className="text-xs uppercase tracking-[0.16em]" style={{ color: accent.hex }}>
                Opened in an In-App Browser
              </p>
              <p className="text-xs text-[#E5E7EB] leading-relaxed">
                For one-tap Home Screen installation, tap the browser menu (•••) and choose{' '}
                <strong>Open in {isIOS ? 'Safari' : 'Chrome'}</strong>, or copy the storefront link
                below.
              </p>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Link Copied' : 'Copy Storefront Link'}
              </button>
            </div>
          )}

          {isIOS ? (
            <div className="space-y-4">
              <h3 className="font-editorial text-2xl text-[#F8F6F3]">Add to iPhone / iPad</h3>
              <ol className="space-y-3 text-xs text-[#E5E7EB]">
                <li className="flex items-start gap-3">
                  <Share className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accent.hex }} />
                  <span>
                    Tap the <strong>Share</strong> icon in the Safari bottom or top toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <PlusSquare className="w-4 h-4 shrink-0 mt-0.5" style={{ color: accent.hex }} />
                  <span>
                    Scroll down and tap <strong>Add to Home Screen</strong>, then confirm{' '}
                    <strong>Add</strong>.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3">
              <h3 className="font-editorial text-2xl text-[#F8F6F3]">Install on Your Device</h3>
              <p className="text-xs text-[#E5E7EB] leading-relaxed">
                Open your browser menu (⋮) and select <strong>Install app</strong> or{' '}
                <strong>Add to Home screen</strong> to launch KINETIC SOLE in standalone app mode.
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 text-[11px] uppercase tracking-[0.2em] border ks-hairline text-[#F8F6F3] hover:bg-white/5 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
