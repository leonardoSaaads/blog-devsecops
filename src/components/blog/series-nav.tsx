import { ArrowRight, Layers } from "lucide-react";
import Link from "next/link";
import type { SeriesNavigation } from "@/lib/content/series";
import { cn } from "@/lib/utils";

/**
 * Series navigation: the whole arc (published and upcoming parts), the current part
 * highlighted. `variant="next"` is the compact call to action at the end of an article.
 */
export function SeriesNav({
  series,
  variant = "full",
}: {
  series: SeriesNavigation;
  variant?: "full" | "next";
}) {
  const next = series.entries.find((entry) => entry.part === series.current + 1);

  if (variant === "next") {
    if (!next) return null;
    return (
      <aside
        aria-label={`Next in the series ${series.title}`}
        className="not-prose mt-12 rounded-2xl border border-border bg-[linear-gradient(120deg,var(--accent-soft),transparent_65%)] p-5 sm:p-6"
        data-testid="series-next"
      >
        <p className="smallcaps text-xs font-semibold text-accent-strong">
          Next in “{series.title}” · Part {next.part} of {series.total}
        </p>
        {next.slug ? (
          <Link
            href={`/blog/${next.slug}`}
            className="group mt-2 flex items-center justify-between gap-4 font-serif text-xl font-semibold leading-snug"
          >
            {next.title}
            <ArrowRight
              className="size-5 shrink-0 transition group-hover:translate-x-1"
              aria-hidden="true"
            />
          </Link>
        ) : (
          <p className="mt-2 font-serif text-xl font-semibold leading-snug">
            {next.title}{" "}
            <span className="ml-1 align-middle font-sans text-xs font-medium text-muted-foreground">
              (in preparation)
            </span>
          </p>
        )}
        <p className="mt-1 font-mono text-xs text-muted-foreground">{next.scope}</p>
      </aside>
    );
  }

  return (
    <nav
      aria-label={`Series: ${series.title}`}
      className="mx-auto mt-8 max-w-5xl rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-6"
      data-testid="series-nav"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="inline-flex items-center gap-2 text-sm font-semibold">
          <Layers className="size-4 text-accent" aria-hidden="true" />
          <span className="smallcaps text-accent-strong">Series</span>
          <span className="font-serif text-base">{series.title}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Part {series.current} of {series.total}
        </p>
      </div>
      <p className="mt-1 max-w-3xl text-sm text-muted-foreground">{series.description}</p>

      {/* Progress rail: one segment per part. */}
      <div className="mt-4 flex gap-1.5" aria-hidden="true">
        {series.entries.map((entry) => (
          <span
            key={entry.part}
            className={cn(
              "h-1 flex-1 rounded-full",
              entry.part === series.current
                ? "bg-accent"
                : entry.slug
                  ? "bg-accent/40"
                  : "bg-border",
            )}
          />
        ))}
      </div>

      <ol className="mt-4 grid gap-3 md:grid-cols-3">
        {series.entries.map((entry) => {
          const isCurrent = entry.part === series.current;
          const body = (
            <>
              <span className="font-mono text-xs text-muted-foreground">
                Part {entry.part}
                {!entry.slug && " · in preparation"}
              </span>
              <span className="mt-1 block font-serif font-semibold leading-snug">
                {entry.title}
              </span>
              <span className="mt-1 block font-mono text-xs text-accent-strong">{entry.scope}</span>
            </>
          );
          return (
            <li key={entry.part}>
              {entry.slug && !isCurrent ? (
                <Link
                  href={`/blog/${entry.slug}`}
                  className="block h-full rounded-xl border border-border p-3 transition hover:border-accent"
                >
                  {body}
                </Link>
              ) : (
                <div
                  aria-current={isCurrent ? "page" : undefined}
                  className={cn(
                    "h-full rounded-xl border p-3",
                    isCurrent
                      ? "border-accent bg-accent-soft"
                      : "border-dashed border-border text-muted-foreground",
                  )}
                >
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
