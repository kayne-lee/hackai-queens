import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { BRAND } from "~/components/brand";

/**
 * Social share card (og:image / twitter:image) for every page that doesn't
 * define its own. Built from the brand SVGs only: the wordmark in
 * horizontal.svg is outlined paths, so no font file is needed. The tagline
 * travels in og:title alongside the image.
 */
export const alt = `${BRAND.name}: ${BRAND.tagline}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage() {
  const svg = await readFile(
    join(process.cwd(), "public/brand/horizontal.svg"),
    "utf8",
  );
  const lockup = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f9f9f9",
          backgroundImage:
            "linear-gradient(to right, rgba(8,35,56,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(8,35,56,0.06) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      >
        {/* horizontal.svg viewBox is 464.5 × 82 */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={lockup} width={840} height={148} alt="" />
      </div>
    ),
    size,
  );
}
