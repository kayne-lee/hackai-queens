/**
 * Curated Google Fonts for portfolios. `stack` is the CSS font-family and
 * `google` is the `family=` query for fonts.googleapis.com (omitted for the
 * default Geist, which next/font already loads).
 *
 * Fonts are loaded on demand by injecting a stylesheet <link> once, so the
 * public portfolio and the editor preview share the exact same type.
 */
export type FontOption = {
  id: string;
  name: string;
  stack: string;
  google?: string;
};

export const FONTS: FontOption[] = [
  {
    id: "geist",
    name: "Geist (default)",
    stack: "var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif",
  },
  {
    id: "inter",
    name: "Inter",
    stack: '"Inter", ui-sans-serif, system-ui, sans-serif',
    google: "Inter:wght@400;500;600;700;800;900",
  },
  {
    id: "sora",
    name: "Sora",
    stack: '"Sora", ui-sans-serif, system-ui, sans-serif',
    google: "Sora:wght@400;500;600;700;800",
  },
  {
    id: "space-grotesk",
    name: "Space Grotesk",
    stack: '"Space Grotesk", ui-sans-serif, system-ui, sans-serif',
    google: "Space+Grotesk:wght@400;500;600;700",
  },
  {
    id: "dm-sans",
    name: "DM Sans",
    stack: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    google: "DM+Sans:wght@400;500;600;700;800",
  },
  {
    id: "manrope",
    name: "Manrope",
    stack: '"Manrope", ui-sans-serif, system-ui, sans-serif',
    google: "Manrope:wght@400;500;600;700;800",
  },
  {
    id: "outfit",
    name: "Outfit",
    stack: '"Outfit", ui-sans-serif, system-ui, sans-serif',
    google: "Outfit:wght@400;500;600;700;800;900",
  },
  {
    id: "fraunces",
    name: "Fraunces (serif)",
    stack: '"Fraunces", ui-serif, Georgia, serif',
    google: "Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700;9..144,900",
  },
  {
    id: "poppins",
    name: "Poppins",
    stack: '"Poppins", ui-sans-serif, system-ui, sans-serif',
    google: "Poppins:wght@400;500;600;700;800",
  },
  {
    id: "playfair",
    name: "Playfair Display (serif)",
    stack: '"Playfair Display", ui-serif, Georgia, serif',
    google: "Playfair+Display:wght@400;500;600;700;800;900",
  },
  {
    id: "ibm-plex-mono",
    name: "IBM Plex Mono",
    stack: '"IBM Plex Mono", ui-monospace, monospace',
    google: "IBM+Plex+Mono:wght@400;500;600",
  },
];

const DEFAULT_FONT = FONTS[0];

export function fontStack(id: string | null | undefined): string {
  return FONTS.find((font) => font.id === id)?.stack ?? DEFAULT_FONT.stack;
}

/** Inject the Google Fonts stylesheet for `id` once (client-only, no-op on server). */
export function ensureFont(id: string | null | undefined): void {
  if (typeof document === "undefined") return;
  const font = FONTS.find((option) => option.id === id);
  if (!font?.google) return;
  const selector = `link[data-cc-font="${font.id}"]`;
  if (document.querySelector(selector)) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${font.google}&display=swap`;
  link.setAttribute("data-cc-font", font.id);
  document.head.appendChild(link);
}
