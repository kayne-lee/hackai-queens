"use client";

import { useEffect } from "react";

import {
  VideoModal,
  useVideoModal,
  type UgcVideo,
} from "~/components/creator/ugc-video";
import { ensureFont, fontStack } from "~/lib/fonts";
import type { PortfolioSection, PortfolioTheme } from "~/lib/json";
import ClassicTemplate from "./templates/classic";
import EditorialTemplate from "./templates/editorial";
import StudioTemplate from "./templates/studio";
import type {
  PortfolioCreatorView,
  PortfolioItemView,
  TemplateProps,
} from "./templates/shared";

export type { PortfolioCreatorView, PortfolioItemView } from "./templates/shared";

export type PortfolioViewProps = {
  title?: string | null;
  templateId: string;
  theme: PortfolioTheme;
  creator: PortfolioCreatorView;
  sections: PortfolioSection[];
  items: PortfolioItemView[];
  /** Editor preview: keep widgets interactive but mark the canvas. */
  preview?: boolean;
};

type TemplateComponent = (props: TemplateProps) => React.ReactElement;

const TEMPLATES: Record<string, TemplateComponent> = {
  classic: ClassicTemplate,
  studio: StudioTemplate,
  // Legacy id kept so portfolios saved as "figma" still render the design.
  figma: StudioTemplate,
  editorial: EditorialTemplate,
};

/**
 * The portfolio as it renders publicly. Shared by `/p/[slug]` and the Wix-style
 * editor so the live preview is the real thing. `templateId` picks the layout;
 * the theme carries colors + the chosen Google Font.
 */
export function PortfolioView(props: PortfolioViewProps) {
  const { playing, play, close } = useVideoModal();

  useEffect(() => {
    ensureFont(props.theme.font);
  }, [props.theme.font]);

  const Template = TEMPLATES[props.templateId] ?? ClassicTemplate;
  const sections = props.sections.map(cleanStatsSection);
  const fontFamily = fontStack(props.theme.font);

  function playVideo(video: UgcVideo) {
    play(video);
  }

  return (
    <>
      <Template
        {...props}
        sections={sections}
        onPlay={playVideo}
        fontFamily={fontFamily}
      />
      <VideoModal video={playing} onClose={close} />
    </>
  );
}

/**
 * Older portfolios saved their Reach line as "— followers · — avg views" when
 * the numbers were unknown. Drop the unknown parts so no "—" placeholder ever
 * shows; a body with nothing left becomes empty and the template hides it.
 */
function cleanStatsSection(section: PortfolioSection): PortfolioSection {
  if (section.type !== "stats" || !section.body) return section;
  const body = section.body
    .split("·")
    .map((part) => part.trim())
    .filter((part) => part && !part.startsWith("—"))
    .join(" · ");
  return { ...section, body: body || undefined };
}
