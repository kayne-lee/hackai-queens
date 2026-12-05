/**
 * Portfolio color palettes (shared by the server builder and the editor).
 * `templateId` controls layout; a palette sets the theme colors (plus optional
 * extras used by the richer templates) and suggests a Google Font.
 */
export type PaletteDef = {
  key: string;
  name: string;
  background: string;
  foreground: string;
  accent: string;
  /** Extra tokens for the richer templates. */
  surface?: string;
  muted?: string;
  accent2?: string;
  accentSoft?: string;
  border?: string;
  /** Suggested Google Font id (applied when the palette is picked). */
  font?: string;
};

export const PALETTES: Record<string, PaletteDef> = {
  cool_sky: {
    key: "cool_sky",
    name: "Cool sky",
    background: "#deeefa",
    foreground: "#082338",
    accent: "#5aa9e6",
  },
  sky_blue: {
    key: "sky_blue",
    name: "Sky blue",
    background: "#e6f4fe",
    foreground: "#042d48",
    accent: "#7fc8f8",
  },
  royal_gold: {
    key: "royal_gold",
    name: "Royal gold",
    background: "#fffade",
    foreground: "#453a00",
    accent: "#ffe45e",
  },
  rose_kiss: {
    key: "rose_kiss",
    name: "Rose kiss",
    background: "#ffdfe9",
    foreground: "#460015",
    accent: "#ff6392",
  },
  // ── Studio theme modes ──────────────────────────────────────────────────
  // "figma" is a legacy key (was violet); it now renders on the brand palette
  // so older portfolios keep working without any violet.
  figma: {
    key: "figma",
    name: "Studio · Snow",
    background: "#f9f9f9",
    foreground: "#082338",
    accent: "#5aa9e6",
    surface: "#ffffff",
    muted: "#4f6b82",
    accent2: "#ff6392",
    accentSoft: "#deeefa",
    border: "#d4e5f3",
    font: "geist",
  },
  verde: {
    key: "verde",
    name: "Studio · Verde",
    background: "#f4f6ec",
    foreground: "#1d2a1b",
    accent: "#2e7d4f",
    surface: "#ffffff",
    muted: "#5e6a55",
    accent2: "#f4a73b",
    accentSoft: "#e2efdd",
    border: "#dce5d2",
    font: "playfair",
  },
  midnight: {
    key: "midnight",
    name: "Studio · Midnight",
    background: "#111219",
    foreground: "#f4f4f8",
    accent: "#ff5c8a",
    surface: "#1c1e29",
    muted: "#a2a5b9",
    accent2: "#5aa9e6",
    accentSoft: "#2a2a2f",
    border: "#2e3142",
    font: "space-grotesk",
  },
  editorial: {
    key: "editorial",
    name: "Editorial",
    background: "#f6f1e7",
    foreground: "#1a1a1a",
    accent: "#b5462f",
    surface: "#fffdf7",
    muted: "#6b6253",
    accent2: "#d98c3f",
    accentSoft: "#efe4d2",
    border: "#e2d6c2",
    font: "fraunces",
  },
};

export const PALETTE_LIST: PaletteDef[] = Object.values(PALETTES);

export function paletteValues(palette?: string | null): {
  background: string;
  foreground: string;
  accent: string;
  palette: string;
  surface?: string;
  muted?: string;
  accent2?: string;
  accentSoft?: string;
  border?: string;
} {
  const found = PALETTES[palette ?? ""] ?? PALETTES.cool_sky;
  return {
    background: found.background,
    foreground: found.foreground,
    accent: found.accent,
    palette: found.key,
    surface: found.surface,
    muted: found.muted,
    accent2: found.accent2,
    accentSoft: found.accentSoft,
    border: found.border,
  };
}
