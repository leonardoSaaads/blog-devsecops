/**
 * Article series. A series is declared here (title and the planned parts) and each
 * article joins it through its frontmatter (`series: { id, part }`). Parts that are not
 * published yet still appear in the series navigation as "in preparation", so readers
 * see the whole arc from the first article on.
 */
export interface SeriesPart {
  part: number;
  title: string;
  /** Objects or topics covered, shown as a short subtitle (e.g., "XCVR → PTP → ETTP"). */
  scope: string;
}

export interface SeriesDefinition {
  title: string;
  description: string;
  parts: readonly SeriesPart[];
}

export const SERIES = {
  "transceiver-to-vlan": {
    title: "From Transceiver to VLAN",
    description:
      "A walk along the managed objects of an open packet-optical platform, following the information from the photons in a pluggable to a VLAN service.",
    parts: [
      {
        part: 1,
        title: "Photons, pluggables and termination points",
        scope: "XCVR → PTP → ETTP",
      },
      {
        part: 2,
        title: "Logical ports and classifiers: which frame belongs to which flow",
        scope: "Logical port → Classifier",
      },
      {
        part: 3,
        title: "Flow points and forwarding domains: building the VLAN service",
        scope: "FP → FD → VLAN",
      },
    ],
  },
} as const satisfies Record<string, SeriesDefinition>;

export type SeriesId = keyof typeof SERIES;
export const SERIES_IDS = Object.keys(SERIES) as [SeriesId, ...SeriesId[]];

export interface SeriesEntry extends SeriesPart {
  /** Slug of the published article for this part, if any. */
  slug?: string;
}

export interface SeriesNavigation {
  id: SeriesId;
  title: string;
  description: string;
  current: number;
  total: number;
  entries: SeriesEntry[];
}

/**
 * Builds the navigation of a series from the published articles. Pure: receives the
 * article list (slug + series membership) so it can be tested without the filesystem.
 */
export function buildSeriesNavigation(
  id: SeriesId,
  current: number,
  posts: readonly { slug: string; series?: { id: SeriesId; part: number } }[],
): SeriesNavigation {
  const definition: SeriesDefinition = SERIES[id];
  const bySlug = new Map(
    posts.filter((post) => post.series?.id === id).map((post) => [post.series!.part, post.slug]),
  );
  return {
    id,
    title: definition.title,
    description: definition.description,
    current,
    total: definition.parts.length,
    entries: definition.parts.map((part) => ({ ...part, slug: bySlug.get(part.part) })),
  };
}
