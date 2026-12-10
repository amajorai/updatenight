import type { Metadata } from "next";
import Link from "next/link";
import { PAGE_FRAME } from "@/lib/site-nav";

export const metadata: Metadata = {
  title: "Update Night Documentation",
  description:
    "Set up, use and self-host the Update Night AI developer tools catalog.",
};

const tools = [
  {
    href: "/docs/cli",
    title: "CLI",
    command: "cargo binstall un",
    description:
      "A keyboard-driven Rust terminal UI. Browse, search, and read catalog entries without leaving your terminal.",
  },
  {
    href: "/docs/mcp",
    title: "MCP Server",
    command: "cargo binstall updatenight-mcp",
    description:
      "Give Claude Desktop, Cursor, Windsurf, and other AI assistants direct access to the Update Night catalog via four MCP tools.",
  },
  {
    href: "/docs/skill",
    title: "Claude Code Skill",
    command: "/updatenight-newsletter",
    description:
      "A Claude Code slash command skill that lets you search and browse the catalog directly inside an agent session.",
  },
];

const guides = [
  {
    href: "/docs/getting-started",
    title: "Getting Started",
    description: "What Update Night is, who it's for, and how to get access.",
  },
  {
    href: "/docs/user-guide",
    title: "User Guide",
    description: "Search, browse, library, organizations, and pricing.",
  },
  {
    href: "/docs/cli",
    title: "CLI Reference",
    description: "Install, authenticate, and navigate the un terminal UI.",
  },
  {
    href: "/docs/mcp",
    title: "MCP Server",
    description: "Tools reference and configuration for 12 supported hosts.",
  },
  {
    href: "/docs/api",
    title: "API Reference",
    description: "REST API for programmatic catalog access and integrations.",
  },
  {
    href: "/docs/self-hosting",
    title: "Self-Hosting",
    description: "Run the full stack on your own infrastructure.",
  },
];

const focus =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

export default function HomePage() {
  return (
    <main className={`${PAGE_FRAME} flex flex-1 flex-col py-12 sm:py-16`}>
      <div className="max-w-2xl">
        <h1 className="font-medium text-[34px] leading-[1.05] tracking-[-0.035em] sm:text-[46px]">
          Update Night documentation
        </h1>
        <p className="mt-4 text-[16px] text-foreground/60 leading-relaxed">
          Everything you need to use and build with the Update Night AI
          developer tools catalog, from quick setup to self-hosting your own
          instance.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            className={`flex h-12 items-center justify-center rounded-full bg-foreground px-6 font-semibold text-[16px] text-background transition-opacity duration-150 hover:opacity-85 ${focus}`}
            href="/docs"
          >
            Browse the docs
          </Link>
          <Link
            className={`flex h-12 items-center justify-center rounded-full bg-frame px-6 font-semibold text-[16px] text-foreground transition-colors duration-150 hover:bg-frame-hover ${focus}`}
            href="/docs/getting-started"
          >
            Get started
          </Link>
        </div>
      </div>

      <div className="mt-14 grid grid-cols-1 gap-4 md:grid-cols-3">
        {tools.map((tool) => (
          <Link
            className={`group flex flex-col rounded-3xl bg-frame p-6 transition-colors duration-150 hover:bg-frame-hover ${focus}`}
            href={tool.href}
            key={tool.href}
          >
            <h2 className="font-semibold text-[18px] tracking-[-0.02em]">
              {tool.title}
            </h2>
            <p className="mt-2 mb-5 text-[14.5px] text-foreground/60 leading-relaxed">
              {tool.description}
            </p>
            <code className="mt-auto rounded-xl bg-background px-3 py-2 font-mono text-[13px] text-foreground">
              {tool.command}
            </code>
          </Link>
        ))}
      </div>

      <section className="mt-16">
        <h2 className="text-[12.5px] text-foreground/45 uppercase tracking-[0.12em]">
          All documentation
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {guides.map((guide) => (
            <Link
              className={`flex flex-col gap-1 rounded-2xl border border-border p-4 transition-colors duration-150 hover:bg-frame ${focus}`}
              href={guide.href}
              key={guide.href}
            >
              <span className="font-medium text-[15px]">{guide.title}</span>
              <span className="text-[14px] text-foreground/60">
                {guide.description}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
