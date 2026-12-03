"use client";

import { useTheme } from "next-themes";
import { useEffect, useId, useState } from "react";

/**
 * Renders a Mermaid diagram. Used directly as `<Mermaid chart="..." />` and as
 * the target of `remarkMdxMermaid`, which turns ```mermaid code blocks into
 * this component at build time. The diagram uses the page's own font.
 */
export function Mermaid({ chart }: { chart: string }) {
  const id = useId();
  const { resolvedTheme } = useTheme();
  const [svg, setSvg] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFailed(false);

    const render = async () => {
      const { default: mermaid } = await import("mermaid");
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        fontFamily: "inherit",
        theme: resolvedTheme === "dark" ? "dark" : "default",
      });
      const { svg: rendered } = await mermaid.render(
        `mermaid-${id.replace(/[^a-zA-Z0-9]/g, "")}`,
        chart.replaceAll("\\n", "\n"),
      );
      if (!cancelled) setSvg(rendered);
    };

    render().catch(() => {
      if (!cancelled) setFailed(true);
    });

    return () => {
      cancelled = true;
    };
  }, [chart, id, resolvedTheme]);

  if (failed) {
    return (
      <pre className="my-4 overflow-x-auto rounded-lg bg-fd-secondary/50 p-4 text-sm">
        <code>{chart}</code>
      </pre>
    );
  }

  if (!svg) {
    return (
      <div
        aria-label="Loading diagram"
        className="my-4 min-h-32 rounded-xl bg-fd-secondary/40"
        role="status"
      />
    );
  }

  return (
    <div
      className="my-4 flex justify-center overflow-x-auto [&_svg]:max-w-full"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: Mermaid's own SVG output, rendered with securityLevel "strict"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
