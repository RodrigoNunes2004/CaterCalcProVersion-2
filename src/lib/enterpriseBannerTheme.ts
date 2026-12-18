/**
 * Enterprise Operations Hub banner palette.
 * Scoped to the banner so global navigation tokens stay unchanged.
 */
export const ENTERPRISE_BANNER = {
  light: {
    bgStart: "#FFF4EC",
    bgEnd: "#FFFFFF",
    heading: "#18181B",
    paragraph: "#475569",
    badgeBg: "#FCE3D4",
    badgeText: "#9A3412",
    border: "#F1CDBB",
    accent: "#F56A3F",
    primaryButton: "#C2410C",
    primaryButtonHover: "#9A3412",
  },
  dark: {
    bgStart: "#30231D",
    bgEnd: "#18181B",
    heading: "#FAFAFA",
    paragraph: "#CBD5E1",
    badgeBg: "#492C20",
    badgeText: "#FDBA91",
    border: "#65402E",
    accent: "#F56A3F",
    primaryButton: "#C2410C",
    primaryButtonHover: "#9A3412",
  },
} as const;

function srgbChannel(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const n = hex.replace("#", "");
  const r = srgbChannel(parseInt(n.slice(0, 2), 16));
  const g = srgbChannel(parseInt(n.slice(2, 4), 16));
  const b = srgbChannel(parseInt(n.slice(4, 6), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two sRGB hex colours. */
export function contrastRatio(foreground: string, background: string): number {
  const L1 = relativeLuminance(foreground);
  const L2 = relativeLuminance(background);
  const lighter = Math.max(L1, L2);
  const darker = Math.min(L1, L2);
  return (lighter + 0.05) / (darker + 0.05);
}
