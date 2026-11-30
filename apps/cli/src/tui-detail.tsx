import type { Entry, NewsItem } from "./api.ts";
import type { SelectedItem } from "./tui-state.ts";
import { COLORS } from "./tui-theme.ts";

export function DetailDialog({
	detail,
	height,
	status,
	width,
}: {
	readonly detail: SelectedItem;
	readonly height: number;
	readonly status: string | null;
	readonly width: number;
}) {
	const dialogWidth = Math.max(30, Math.floor(width * 0.8));
	const dialogHeight = Math.max(8, Math.floor(height * 0.8));
	return (
		<box
			alignItems="center"
			backgroundColor="#08090d"
			height="100%"
			justifyContent="center"
			left={0}
			position="absolute"
			top={0}
			width="100%"
		>
			<box
				backgroundColor="#191d26"
				border
				borderColor={COLORS.yellow}
				borderStyle="double"
				flexDirection="column"
				height={dialogHeight}
				padding={1}
				width={dialogWidth}
			>
				<box flexDirection="row" justifyContent="space-between">
					<text fg={COLORS.yellow}>
						<strong>
							{detail.kind === "entry" ? "ENTRY DETAIL" : "NEWS DETAIL"}
						</strong>
					</text>
					<text fg={COLORS.muted}>
						{`Esc close · o open URL${detail.kind === "entry" ? " · i install files" : ""}`}
					</text>
				</box>
				<scrollbox flexGrow={1} focused>
					{detail.kind === "entry" ? (
						<EntryDetail entry={detail.item} />
					) : (
						<NewsDetail item={detail.item} />
					)}
				</scrollbox>
				{status ? (
					<text
						fg={status.startsWith("Installed") ? COLORS.green : COLORS.error}
					>
						{status}
					</text>
				) : null}
			</box>
		</box>
	);
}

function EntryDetail({ entry }: { readonly entry: Entry }) {
	return (
		<box flexDirection="column" paddingTop={1}>
			<text fg={COLORS.foreground}>
				<strong>{entry.name}</strong>
			</text>
			<text fg={COLORS.muted}>{entry.tagline}</text>
			<box marginBottom={1} />
			{entry.description ? (
				<>
					<text fg={COLORS.foreground}>{entry.description}</text>
					<box marginBottom={1} />
				</>
			) : null}
			{entry.installSnippet ? (
				<>
					<text fg={COLORS.yellow}>
						<strong>Install</strong>
					</text>
					<text fg={COLORS.cyan}>{entry.installSnippet}</text>
					<box marginBottom={1} />
				</>
			) : null}
			<text fg={COLORS.foreground}>{`Pricing: ${entry.pricing ?? "—"}`}</text>
			<text fg={COLORS.foreground}>
				{`Categories: ${entry.categories.join(", ") || "Uncategorized"}`}
			</text>
			<text fg={COLORS.cyan}>{`Homepage: ${entry.homepageUrl}`}</text>
			{entry.repoUrl ? (
				<text fg={COLORS.cyan}>{`Repository: ${entry.repoUrl}`}</text>
			) : null}
			{entry.docsUrl ? (
				<text fg={COLORS.cyan}>{`Docs: ${entry.docsUrl}`}</text>
			) : null}
		</box>
	);
}

function NewsDetail({ item }: { readonly item: NewsItem }) {
	return (
		<box flexDirection="column" paddingTop={1}>
			<text fg={COLORS.foreground}>
				<strong>{item.title}</strong>
			</text>
			<text fg={COLORS.muted}>
				{`${item.postedAt.slice(0, 10)}  ·  ${item.sourceName}`}
			</text>
			<box marginBottom={1} />
			<text fg={COLORS.foreground}>{item.summary}</text>
			<box marginBottom={1} />
			<text fg={COLORS.cyan}>{`Topics: ${item.topics.join(", ")}`}</text>
			<text fg={COLORS.cyan}>{`Source: ${item.sourceUrl}`}</text>
		</box>
	);
}
