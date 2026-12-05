"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export type ChartItem = {
  id: string;
  title?: string | null;
  type?: string | null;
  views?: number | null;
  likes?: number | null;
  shares?: number | null;
};

type Datum = {
  name: string;
  views: number;
  likes: number;
  shares: number;
  engagement: number;
  full: string;
};

function compact(value: number): string {
  return Intl.NumberFormat("en", { notation: "compact" }).format(value);
}

function buildData(items: ChartItem[]): Datum[] {
  return items
    .filter(
      (item) =>
        (item.type ?? "VIDEO") === "VIDEO" &&
        (item.views != null || item.likes != null || item.shares != null),
    )
    .map((item, index) => {
      const views = item.views ?? 0;
      const likes = item.likes ?? 0;
      const shares = item.shares ?? 0;
      const engagement = views > 0 ? ((likes + shares) / views) * 100 : 0;
      return {
        name: `V${index + 1}`,
        views,
        likes,
        shares,
        engagement: Math.round(engagement * 10) / 10,
        full: item.title?.slice(0, 60) ?? `Video ${index + 1}`,
      };
    });
}

const tooltipStyle = {
  borderRadius: 12,
  border: "2px solid #082338",
  boxShadow: "3px 3px 0 #082338",
  fontSize: 12,
} as const;

type TooltipEntry = { payload?: { full?: string } };

/** Tooltip label = the full video title, not the short "V1" axis tick. */
function tipLabel(
  _label: unknown,
  payload?: ReadonlyArray<TooltipEntry>,
): string {
  return payload?.[0]?.payload?.full ?? "";
}

/** Spread of metrics across the creator's cached videos. */
export function PortfolioCharts({
  items,
  accent,
  foreground,
}: {
  items: ChartItem[];
  accent: string;
  foreground: string;
}) {
  const data = buildData(items);

  if (!data.length) {
    return (
      <p className="text-sm font-medium opacity-70">
        Import your TikTok videos to show performance charts here.
      </p>
    );
  }

  const axis = { fontSize: 11, fill: foreground } as const;
  const grid = { stroke: foreground, strokeOpacity: 0.12 } as const;

  return (
    <div className="flex flex-col gap-5">
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} {...grid} />
            <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} />
            <YAxis
              tick={axis}
              tickLine={false}
              axisLine={false}
              tickFormatter={(value: number) => compact(value)}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              cursor={{ fill: foreground, fillOpacity: 0.06 }}
              formatter={(value) => compact(Number(value))}
              labelFormatter={tipLabel}
            />
            <Bar dataKey="views" name="Views" fill={accent} radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div className="h-52 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} {...grid} />
              <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} />
              <YAxis
                tick={axis}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value: number) => compact(value)}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                cursor={{ fill: foreground, fillOpacity: 0.06 }}
                formatter={(value) => compact(Number(value))}
                labelFormatter={tipLabel}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="likes" name="Likes" fill={accent} radius={[4, 4, 0, 0]} />
              <Bar
                dataKey="shares"
                name="Shares"
                fill={foreground}
                fillOpacity={0.55}
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="h-52 w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid vertical={false} {...grid} />
              <XAxis dataKey="name" tick={axis} tickLine={false} axisLine={false} />
              <YAxis
                tick={axis}
                tickLine={false}
                axisLine={false}
                unit="%"
                width={40}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value) => `${Number(value)}%`}
                labelFormatter={tipLabel}
              />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Line
                type="monotone"
                dataKey="engagement"
                name="Engagement rate"
                stroke={accent}
                strokeWidth={3}
                dot={{ r: 3, fill: accent }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
