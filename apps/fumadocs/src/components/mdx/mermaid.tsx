"use client";

import { useTheme } from "next-themes";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";

/** The width in the first line of Mermaid's SVG, `viewBox="x y width height"`. */
const VIEW_BOX = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) /;

/** A flowchart, after its optional frontmatter: it takes the two node kinds. */
const FLOWCHART = /^(?:---[\s\S]*?---\s*)?(?:flowchart|graph)\b/;

/**
 * A CSS colour as #rrggbb, laid over `under` the way the page shows it, so
 * fumadocs' see-through tokens (hsla, oklch) reach Mermaid as plain colours.
 */
function solid(
  paint: CanvasRenderingContext2D,
  color: string,
  under: string,
  alpha = 1,
): string {
  paint.globalAlpha = 1;
  paint.fillStyle = under;
  paint.fillRect(0, 0, 1, 1);
  paint.globalAlpha = alpha;
  paint.fillStyle = color || under;
  paint.fillRect(0, 0, 1, 1);
  const [red, green, blue] = paint.getImageData(0, 0, 1, 1).data;
  return `#${[red, green, blue].map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

/**
 * The site's colours for Mermaid's base theme, read from fumadocs' tokens
 * when the diagram renders. The panel is the app's frame colour, and boxes
 * sit on it in the page colour, without borders.
 * Flowcharts also get two node kinds: `class id done` for where a flow ends
 * well (the primary colour) and `class id stop` for where it is refused.
 */
function palette() {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(name).trim();
  const paint = document
    .createElement("canvas")
    .getContext("2d", { willReadFrequently: true });
  if (paint === null) {
    return null;
  }
  const page = solid(paint, token("--color-fd-background"), "#ffffff");
  const panel = solid(paint, token("--color-fd-card"), page);
  const box = page;
  const text = solid(paint, token("--color-fd-foreground"), panel);
  const line = solid(paint, token("--color-fd-muted-foreground"), panel);
  const done = solid(paint, token("--color-fd-primary"), panel);
  const doneText = solid(paint, token("--color-fd-primary-foreground"), done);
  const stop = solid(paint, token("--color-fd-error"), panel, 0.16);
  return {
    classes: [
      `classDef done fill:${done},stroke:${done},color:${doneText}`,
      `classDef stop fill:${stop},stroke:${stop},color:${text}`,
    ].join("\n"),
    themeVariables: {
      background: "transparent",
      fontFamily: getComputedStyle(document.body).fontFamily,
      fontSize: "14px",
      primaryColor: box,
      mainBkg: box,
      primaryBorderColor: box,
      nodeBorder: box,
      primaryTextColor: text,
      textColor: text,
      nodeTextColor: text,
      lineColor: line,
      secondaryColor: panel,
      tertiaryColor: panel,
      clusterBkg: page,
      clusterBorder: page,
      edgeLabelBackground: panel,
      titleColor: text,
    },
  };
}

function naturalWidth(svg: string): number | null {
  const match = VIEW_BOX.exec(svg);
  return match ? Number(match[1]) : null;
}

type DiagramState =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; svg: string; width: number | null };

/**
 * Renders a Mermaid diagram. Used directly as `<Mermaid chart="..." />` and as
 * the target of `remarkMdxMermaid`, which turns ```mermaid code blocks into
 * this component at build time. The diagram takes the page's font and the
 * site's colours, light or dark. On a phone a wide diagram keeps its size
 * and scrolls sideways, with a hint that says so.
 */
export function Mermaid({ chart }: { chart: string }) {
  const id = useId();
  const { resolvedTheme } = useTheme();
  const [state, setState] = useState<DiagramState>({ status: "loading" });
  const [wide, setWide] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    const render = async () => {
      const { default: mermaid } = await import("mermaid");
      const colors = palette();
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "base",
        themeVariables: colors?.themeVariables,
        flowchart: { wrappingWidth: 280, padding: 14 },
      });
      const source = chart.replaceAll("\\n", "\n");
      const { svg } = await mermaid.render(
        `mermaid-${id.replace(/[^a-zA-Z0-9]/g, "")}-${resolvedTheme ?? "light"}`,
        colors && FLOWCHART.test(source.trim())
          ? `${source}\n${colors.classes}`
          : source,
      );
      if (!cancelled) {
        setState({ status: "ready", svg, width: naturalWidth(svg) });
      }
    };

    render().catch(() => {
      if (!cancelled) setState({ status: "failed" });
    });

    return () => {
      cancelled = true;
    };
  }, [chart, id, resolvedTheme]);

  useEffect(() => {
    const element = scroller.current;
    if (state.status !== "ready" || element === null) {
      return;
    }
    const measure = () => {
      const overflows = element.scrollWidth > element.clientWidth + 1;
      setWide(overflows);
      if (overflows) {
        element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
      }
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [state]);

  if (state.status === "failed") {
    return (
      <pre className="my-6 overflow-x-auto rounded-xl bg-fd-card p-4 text-sm">
        <code>{chart}</code>
      </pre>
    );
  }

  if (state.status === "loading") {
    return (
      <div
        aria-label="Loading diagram"
        className="not-prose my-6 min-h-40 animate-pulse rounded-xl bg-fd-card"
        role="status"
      />
    );
  }

  return (
    <figure className="not-prose my-6 rounded-xl bg-fd-card">
      <div
        className="overflow-x-auto overscroll-x-contain p-4 [&_svg]:mx-auto [&_svg]:h-auto max-sm:[&_svg]:!max-w-none max-sm:[&_svg]:w-[var(--diagram-w)] sm:[&_svg]:max-w-full"
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Mermaid's own SVG output, rendered with securityLevel "strict"
        dangerouslySetInnerHTML={{ __html: state.svg }}
        ref={scroller}
        style={
          state.width
            ? ({ "--diagram-w": `${state.width}px` } as CSSProperties)
            : undefined
        }
      />
      {wide ? (
        <figcaption className="flex items-center justify-center gap-1.5 pb-3 text-fd-muted-foreground text-xs sm:hidden">
          <svg
            aria-hidden="true"
            className="size-3.5"
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="2"
            viewBox="0 0 24 24"
          >
            <path d="m18 8 4 4-4 4M2 12h20M6 8l-4 4 4 4" />
          </svg>
          Swipe sideways
        </figcaption>
      ) : null}
    </figure>
  );
}
