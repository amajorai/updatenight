import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Update Night Documentation",
  description:
    "Set up, use and self-host the Update Night AI developer tools catalog.",
};

export default function HomePage() {
  return (
    <main className="flex flex-col flex-1 px-6 py-16 max-w-4xl mx-auto w-full">
      <div className="mb-12 text-center">
        <h1 className="text-4xl font-bold tracking-tight mb-4">
          Update Night Documentation
        </h1>
        <p className="text-lg text-fd-muted-foreground max-w-2xl mx-auto">
          Everything you need to use and build with the Update Night AI
          developer tools catalog — from quick setup to self-hosting your own
          instance.
        </p>
        <div className="mt-8 flex gap-4 justify-center">
          <Link
            href="/docs"
            className="inline-flex items-center px-5 py-2.5 rounded-lg bg-fd-primary text-fd-primary-foreground font-medium text-sm hover:opacity-90 transition-opacity"
          >
            Browse the docs
          </Link>
          <Link
            href="/docs/getting-started"
            className="inline-flex items-center px-5 py-2.5 rounded-lg border border-fd-border font-medium text-sm hover:bg-fd-muted transition-colors"
          >
            Get started
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-16">
        <Link
          href="/docs/cli"
          className="group block rounded-xl border border-fd-border bg-fd-card p-6 hover:border-fd-primary transition-colors"
        >
          <div className="text-2xl mb-3">⌨️</div>
          <h2 className="text-base font-semibold mb-2 group-hover:text-fd-primary transition-colors">
            CLI (<code className="font-mono text-sm">un</code>)
          </h2>
          <p className="text-sm text-fd-muted-foreground">
            A keyboard-driven Rust terminal UI. Browse, search, and read catalog
            entries without leaving your terminal.
          </p>
          <div className="mt-4 text-sm font-mono bg-fd-muted rounded-md px-3 py-2 text-fd-foreground">
            cargo binstall un
          </div>
        </Link>

        <Link
          href="/docs/mcp"
          className="group block rounded-xl border border-fd-border bg-fd-card p-6 hover:border-fd-primary transition-colors"
        >
          <div className="text-2xl mb-3">🔌</div>
          <h2 className="text-base font-semibold mb-2 group-hover:text-fd-primary transition-colors">
            MCP Server
          </h2>
          <p className="text-sm text-fd-muted-foreground">
            Give Claude Desktop, Cursor, Windsurf, and other AI assistants
            direct access to the Update Night catalog via four MCP tools.
          </p>
          <div className="mt-4 text-sm font-mono bg-fd-muted rounded-md px-3 py-2 text-fd-foreground">
            cargo binstall updatenight-mcp
          </div>
        </Link>

        <Link
          href="/docs/skill"
          className="group block rounded-xl border border-fd-border bg-fd-card p-6 hover:border-fd-primary transition-colors"
        >
          <div className="text-2xl mb-3">🧠</div>
          <h2 className="text-base font-semibold mb-2 group-hover:text-fd-primary transition-colors">
            Claude Code Skill
          </h2>
          <p className="text-sm text-fd-muted-foreground">
            A Claude Code slash command skill that lets you search and browse
            the catalog directly inside an agent session.
          </p>
          <div className="mt-4 text-sm font-mono bg-fd-muted rounded-md px-3 py-2 text-fd-foreground">
            /updatenight-newsletter
          </div>
        </Link>
      </div>

      <div className="border-t border-fd-border pt-12">
        <h2 className="text-xl font-semibold mb-6 text-center">
          All Documentation
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            {
              href: "/docs/getting-started",
              title: "Getting Started",
              description:
                "What Update Night is, who it's for, and how to get access.",
            },
            {
              href: "/docs/user-guide",
              title: "User Guide",
              description:
                "Search, browse, library, organizations, and pricing.",
            },
            {
              href: "/docs/cli",
              title: "CLI Reference",
              description:
                "Install, authenticate, and navigate the un terminal UI.",
            },
            {
              href: "/docs/mcp",
              title: "MCP Server",
              description:
                "Tools reference and configuration for 12 supported hosts.",
            },
            {
              href: "/docs/api",
              title: "API Reference",
              description:
                "REST API for programmatic catalog access and integrations.",
            },
            {
              href: "/docs/self-hosting",
              title: "Self-Hosting",
              description: "Run the full stack on your own infrastructure.",
            },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="group flex flex-col gap-1 rounded-lg border border-fd-border p-4 hover:bg-fd-muted transition-colors"
            >
              <span className="font-medium text-sm group-hover:text-fd-primary transition-colors">
                {item.title}
              </span>
              <span className="text-sm text-fd-muted-foreground">
                {item.description}
              </span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
