import type { AccentColorKey } from '../types';

export interface DocumentTuningProps {
  accentColor: AccentColorKey;
  heroScreenScrollVh: number;
}

// Tunable document props in one place (can also be adjusted live in Workspace Settings)
export const DEFAULT_DOCUMENT_PROPS: DocumentTuningProps = {
  accentColor: 'pale-blue',
  heroScreenScrollVh: 135,
};

export const ACCENT_TOKENS: Record<
  AccentColorKey,
  {
    label: string;
    hex: string;
    softRgba: string;
    glowRgba: string;
    textOnAccent: string;
  }
> = {
  'pale-blue': {
    label: 'Pale Blue',
    hex: '#BADCE4',
    softRgba: 'rgba(186, 220, 228, 0.16)',
    glowRgba: 'rgba(186, 220, 228, 0.24)',
    textOnAccent: '#07070A',
  },
  'mid-blue': {
    label: 'Mid Blue',
    hex: '#677284',
    softRgba: 'rgba(103, 114, 132, 0.20)',
    glowRgba: 'rgba(103, 114, 132, 0.28)',
    textOnAccent: '#F8F6F3',
  },
  'deep-slate-blue': {
    label: 'Deep Slate Blue',
    hex: '#222845',
    softRgba: 'rgba(34, 40, 69, 0.34)',
    glowRgba: 'rgba(65, 80, 140, 0.32)',
    textOnAccent: '#F8F6F3',
  },
  'warm-sand': {
    label: 'Warm Sand',
    hex: '#F5EBD5',
    softRgba: 'rgba(245, 235, 213, 0.16)',
    glowRgba: 'rgba(245, 235, 213, 0.22)',
    textOnAccent: '#07070A',
  },
};

export const GARMENT_HUES = [
  { name: 'Basalt Slate', hex: '#2F3440' },
  { name: 'Field Olive', hex: '#636355' },
  { name: 'Oxblood Hide', hex: '#523037' },
  { name: 'Deep Indigo', hex: '#222845' },
  { name: 'Steel Mist', hex: '#677284' },
  { name: 'Raw Bone', hex: '#DFCCBE' },
] as const;

export function formatMoney(cents: number, currency = 'USD'): string {
  const amount = cents / 100;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `$${amount.toFixed(2)}`;
  }
}
