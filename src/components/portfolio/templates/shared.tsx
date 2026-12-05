"use client";

import Link from "next/link";

import type { UgcVideo } from "~/components/creator/ugc-video";
import { BRAND, BrandMark } from "~/components/brand";
import type { PortfolioSection, PortfolioTheme } from "~/lib/json";
import { cn } from "~/lib/utils";

export type PortfolioItemView = {
  id: string;
  type: string;
  url: string;
  thumbnailUrl: string | null;
  title: string | null;
  description: string | null;
  tags: string[];
  views?: number | null;
  likes?: number | null;
  shares?: number | null;
};

export type PortfolioCreatorView = {
  name: string;
  handleTiktok?: string | null;
  handleIg?: string | null;
  city?: string | null;
  followerCount?: number | null;
  avgViews?: number | null;
  totalVideos?: number | null;
  totalLikes?: number | null;
};

export type TemplateProps = {
  title?: string | null;
  templateId: string;
  theme: PortfolioTheme;
  creator: PortfolioCreatorView;
  sections: PortfolioSection[];
  items: PortfolioItemView[];
  preview?: boolean;
  onPlay: (video: UgcVideo) => void;
  fontFamily: string;
};

export function compact(value: number | null | undefined): string {
  if (value == null) return "—";
  return Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

/**
 * Normalize a stat value for display. Full numbers ("2,353,584", "2000000")
 * become compact ("2.4M", "2M") so they never overflow the tiles; anything
 * already formatted ("868K", "14.7%") is left as-is.
 */
export function formatStatValue(value: string): string {
  const trimmed = value.trim();
  const numeric = trimmed.replace(/,/g, "");
  if (/^\d+(?:\.\d+)?$/.test(numeric)) {
    const parsed = Number(numeric);
    if (Number.isFinite(parsed)) {
      return Intl.NumberFormat("en", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(parsed);
    }
  }
  return trimmed;
}

export function metricsFor(
  section: PortfolioSection,
  creator: PortfolioCreatorView,
): Array<{ label: string; value: string }> {
  if (section.metrics?.length) {
    return section.metrics.map((metric) => ({
      ...metric,
      value: formatStatValue(metric.value),
    }));
  }
  const derived = [
    { label: "Followers", value: creator.followerCount },
    { label: "Avg views", value: creator.avgViews },
    { label: "Videos", value: creator.totalVideos },
    { label: "Total likes", value: creator.totalLikes },
  ];
  return derived
    .filter((metric) => metric.value != null)
    .map((metric) => ({ label: metric.label, value: compact(metric.value) }));
}

export function handleOf(creator: PortfolioCreatorView): string | undefined {
  return creator.handleTiktok ?? creator.handleIg ?? undefined;
}

export function toVideo(
  item: PortfolioItemView,
  handle: string | undefined,
): UgcVideo {
  return {
    key: item.id,
    url: item.url,
    thumbnail: item.thumbnailUrl,
    handle,
    caption: item.title ?? item.description,
    views: item.views ?? undefined,
    likes: item.likes ?? undefined,
    shares: item.shares ?? undefined,
  };
}

export function sectionItems(
  section: PortfolioSection,
  itemById: Map<string, PortfolioItemView>,
): PortfolioItemView[] {
  return (section.itemIds ?? [])
    .map((id) => itemById.get(id))
    .filter((item): item is PortfolioItemView => Boolean(item));
}

export function splitItems(items: PortfolioItemView[]): {
  videos: PortfolioItemView[];
  others: PortfolioItemView[];
} {
  return {
    videos: items.filter((item) => item.type === "VIDEO"),
    others: items.filter((item) => item.type !== "VIDEO"),
  };
}

/** Where a brand can reach the creator: their TikTok, else Instagram. */
export function profileLink(
  creator: PortfolioCreatorView,
): { href: string; label: string; handle: string } | undefined {
  const tiktok = creator.handleTiktok?.replace(/^@/, "").trim();
  if (tiktok) {
    return {
      href: `https://www.tiktok.com/@${tiktok}`,
      label: "Message on TikTok",
      handle: `@${tiktok}`,
    };
  }
  const instagram = creator.handleIg?.replace(/^@/, "").trim();
  if (instagram) {
    return {
      href: `https://www.instagram.com/${instagram}`,
      label: "Message on Instagram",
      handle: `@${instagram}`,
    };
  }
  return undefined;
}

/** Pick ink or white text for a solid hex background. */
export function readableOn(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return "#082338";
  const value = parseInt(match[1]!, 16);
  const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map(
    (channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    },
  );
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return luminance > 0.3 ? "#082338" : "#ffffff";
}

/** Quiet Creator Circle attribution, shared by every template footer. */
export function MadeWith({ className }: { className?: string }) {
  return (
    <Link
      href="/"
      className={cn(
        "flex items-center justify-center gap-2 text-xs font-medium opacity-70 transition hover:opacity-100",
        className,
      )}
    >
      <BrandMark variant="flat" className="h-4 w-4" />
      Portfolio on {BRAND.name}
    </Link>
  );
}
