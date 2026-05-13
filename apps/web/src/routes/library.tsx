import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";

import { authMiddleware } from "@/middleware/auth";

type SavedEntry = {
	_id: string;
	note?: string;
	tags: string[];
	createdAt: string;
	entry: {
		_id: string;
		kind: string;
		slug: string;
		name: string;
		tagline: string;
	};
};

const fetchLibrary = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		if (!context.session) {
			return { saves: [] as SavedEntry[], authenticated: false };
		}
		try {
			const { connectMongo, Save } = await import("@updatenight/db");
			await connectMongo();
			const rawSaves = await Save.find({ userId: context.session.user.id })
				.populate("entryId")
				.sort({ createdAt: -1 })
				.lean();
			// biome-ignore lint/suspicious/noExplicitAny: mongoose lean type
			const saves = rawSaves as any[];
			return {
				saves: saves.map((s) => {
					const entry = s.entryId as {
						_id: { toString(): string };
						kind: string;
						slug: string;
						name: string;
						tagline: string;
					};
					return {
						_id: s._id.toString(),
						note: s.note,
						tags: s.tags,
						createdAt: s.createdAt.toISOString(),
						entry: {
							_id: entry._id.toString(),
							kind: entry.kind,
							slug: entry.slug,
							name: entry.name,
							tagline: entry.tagline,
						},
					};
				}) as SavedEntry[],
				authenticated: true,
			};
		} catch {
			return { saves: [] as SavedEntry[], authenticated: true };
		}
	});

export const Route = createFileRoute("/library")({
	loader: () => fetchLibrary(),
	head: () => ({
		meta: [{ title: "Library — Update Night" }],
	}),
	component: LibraryPage,
});

function LibraryPage() {
	const { saves, authenticated } = Route.useLoaderData();

	if (!authenticated) {
		return (
			<div className="container mx-auto max-w-2xl px-4 py-16 text-center">
				<h1 className="mb-3 font-medium text-2xl text-foreground">
					Your library
				</h1>
				<p className="mb-6 text-sm text-foreground/60">
					Sign in to save tools, skills, and MCP servers to your personal
					library.
				</p>
				<Link
					className="inline-flex items-center rounded bg-[#F5C518] px-5 py-2.5 font-medium text-black text-sm transition-colors hover:bg-[#F5C518]/90"
					to="/login"
				>
					Sign in
				</Link>
			</div>
		);
	}

	return (
		<div className="container mx-auto max-w-4xl px-4 py-8">
			<div className="mb-6">
				<h1 className="mb-1 font-medium text-2xl text-foreground">Library</h1>
				<p className="font-medium text-2xl text-foreground/40">
					Your saved tools, skills, and MCP servers.
				</p>
			</div>

			{saves.length === 0 ? (
				<div className="py-16 text-center">
					<p className="mb-4 text-sm text-foreground/40">Nothing saved yet.</p>
					<Link className="text-[#F5C518] text-sm hover:underline" to="/tools">
						Browse the catalog
					</Link>
				</div>
			) : (
				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
					{saves.map((save) => (
						<div className="rounded-md bg-foreground/5 p-4" key={save._id}>
							<Link
								className="mb-1 block font-medium text-sm text-foreground transition-colors hover:text-[#F5C518]"
								params={{ slug: save.entry.slug }}
								to={`/${save.entry.kind}s/$slug` as "/tools/$slug"}
							>
								{save.entry.name}
							</Link>
							<p className="mb-2 line-clamp-2 text-foreground/50 text-xs">
								{save.entry.tagline}
							</p>
							{save.tags.length > 0 && (
								<div className="flex flex-wrap gap-1">
									{save.tags.map((tag) => (
										<span
											className="rounded bg-foreground/10 px-1.5 py-0.5 text-foreground/60 text-xs"
											key={tag}
										>
											{tag}
										</span>
									))}
								</div>
							)}
							{save.note && (
								<p className="mt-2 line-clamp-2 text-foreground/40 text-xs italic">
									{save.note}
								</p>
							)}
						</div>
					))}
				</div>
			)}
		</div>
	);
}
