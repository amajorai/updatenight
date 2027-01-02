import { cn } from "@updatenight/ui/lib/utils";
import { ArrowUpRight, Check, X } from "lucide-react";
import Image from "next/image";
import {
	AssetTile,
	DownloadPills,
	KitSection,
} from "@/src/components/brand-kit/asset-tile";
import {
	BRAND_KIT_ZIP,
	DONTS,
	DOS,
	fileBytes,
	fileSize,
	fileUrl,
	ICONS,
	LOCKUPS,
	MARKS,
	SWATCHES,
} from "@/src/components/brand-kit/brand-kit-data";
import { ColourSwatch } from "@/src/components/brand-kit/colour-swatch";
import { FileDownloadButton } from "@/src/components/download-button/file-download-button";
import { PageShell } from "@/src/components/page-shell";
import { brandKitMetadata } from "@/src/lib/seo/pages";

export const metadata = brandKitMetadata;

const CONTACT = "hello@updatenight.com";

const bigPill =
	"inline-flex h-11 items-center gap-2 rounded-full px-5 font-medium text-[14.5px] outline-none transition focus-visible:ring-2 focus-visible:ring-ring";

const CHAPTERS = [
	{ id: "mark", label: "Mark" },
	{ id: "icons", label: "Icons" },
	{ id: "lockups", label: "Lockups" },
	{ id: "tagline", label: "Tagline" },
	{ id: "colours", label: "Colours" },
	{ id: "type", label: "Type" },
	{ id: "wallpapers", label: "Wallpapers" },
	{ id: "use", label: "Using it" },
] as const;

function DownloadAll() {
	return (
		<FileDownloadButton
			accessibleName={`the brand kit, ZIP, ${fileSize(BRAND_KIT_ZIP)}`}
			href={fileUrl(BRAND_KIT_ZIP)}
			label="Download the kit"
			meta={`ZIP, ${fileSize(BRAND_KIT_ZIP)}`}
			size="lg"
			sizeBytes={fileBytes(BRAND_KIT_ZIP)}
			variant="solid"
			width={272}
		/>
	);
}

export default function BrandKitPage() {
	return (
		<PageShell>
			<header>
				<p className="font-medium text-foreground/60 text-xs uppercase tracking-wider">
					Press and partners
				</p>
				<h1 className="mt-3 max-w-3xl font-display font-normal text-[48px] text-foreground leading-[0.95] tracking-[-0.02em] sm:text-[76px]">
					Brand kit
				</h1>
				<div className="mt-5 flex flex-wrap items-end justify-between gap-x-10 gap-y-6">
					<p className="max-w-lg text-[15px] text-foreground/60 leading-relaxed sm:text-base">
						The mark, the name, our colours and wallpapers. Free to use when you
						write about, review, link to or make videos about Update Night.
					</p>
					<DownloadAll />
				</div>
			</header>

			<div className="relative mt-10 overflow-hidden rounded-3xl bg-frame">
				<Image
					alt="The Update Night mark in the night sky"
					className="aspect-[4/3] h-auto w-full object-cover sm:aspect-[21/9]"
					fetchPriority="high"
					height={1080}
					priority
					src={fileUrl("banner/update-night-banner.jpg")}
					unoptimized
					width={1920}
				/>
			</div>

			<nav
				aria-label="Brand kit chapters"
				className="mt-6 flex flex-wrap gap-1.5"
			>
				{CHAPTERS.map((chapter, i) => (
					<a
						className="inline-flex h-9 items-center gap-2 rounded-full bg-frame px-4 text-[13.5px] text-foreground/75 outline-none transition hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
						href={`#${chapter.id}`}
						key={chapter.id}
					>
						<span className="text-foreground/60 tabular-nums">{i + 1}</span>
						{chapter.label}
					</a>
				))}
			</nav>

			<KitSection
				id="mark"
				index="1"
				intro="An arrow pointing up, under a crescent moon: the new version of everything, every night. Use it in one colour."
				title="The mark"
			>
				<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
					{MARKS.map((asset) => (
						<AssetTile
							asset={asset}
							key={asset.name}
							previewClassName="h-[52%]"
						/>
					))}
				</div>
			</KitSection>

			<KitSection
				id="icons"
				index="2"
				intro="For app stores, avatars and link previews. Square icons with rounded corners, and round badges."
				title="Icons"
			>
				<div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
					{ICONS.map((asset) => (
						<AssetTile
							asset={asset}
							key={asset.name}
							previewClassName="h-[72%]"
						/>
					))}
				</div>
			</KitSection>

			<KitSection
				id="lockups"
				index="3"
				intro="The mark with the name set in Instrument Serif. Use it where people may not know us yet."
				title="Lockups"
			>
				<div className="grid gap-3 lg:grid-cols-3">
					{LOCKUPS.map((asset) => (
						<AssetTile
							asset={asset}
							key={asset.name}
							previewClassName="w-[80%]"
							shape="wide"
						/>
					))}
				</div>
			</KitSection>

			<KitSection
				id="tagline"
				index="4"
				intro="Our one line. Put it under the name or the lockup, or on its own. Keep the full stop and do not reword it."
				title="Tagline"
			>
				<div className="rounded-3xl bg-frame p-6 sm:p-10">
					<p className="font-display text-[44px] text-foreground leading-[0.95] tracking-[-0.02em] sm:text-[76px]">
						The social network{" "}
						<span className="text-foreground/60">for builders.</span>
					</p>
				</div>
			</KitSection>

			<KitSection
				id="colours"
				index="5"
				intro="Night and the first light after it. Tap a colour to copy its code."
				title="Colours"
			>
				<div className="grid grid-cols-2 gap-2 rounded-[28px] bg-frame p-2 lg:grid-cols-4">
					{SWATCHES.map((swatch) => (
						<ColourSwatch key={swatch.name} {...swatch} />
					))}
				</div>
			</KitSection>

			<KitSection
				id="type"
				index="6"
				intro="A serif for headlines and the name, a plain sans for everything else. Both are free."
				title="Type"
			>
				<div className="grid gap-3 lg:grid-cols-2">
					<a
						className="group flex flex-col justify-between gap-12 rounded-3xl bg-frame p-6 outline-none transition hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring sm:p-8"
						href="https://fonts.google.com/specimen/Instrument+Serif"
						rel="noopener noreferrer"
						target="_blank"
					>
						<span className="font-display text-[64px] text-foreground leading-[0.9] tracking-[-0.02em] sm:text-[88px]">
							For <em className="text-foreground/60">builders.</em>
						</span>
						<span className="flex items-center justify-between gap-4 text-[14px]">
							<span>
								<span className="block text-foreground">Instrument Serif</span>
								<span className="block text-foreground/60">
									Headlines and the name. Open Font License.
								</span>
							</span>
							<ArrowUpRight
								aria-hidden="true"
								className="size-5 shrink-0 text-foreground/40 transition group-hover:text-foreground"
							/>
						</span>
					</a>
					<a
						className="group flex flex-col justify-between gap-12 rounded-3xl bg-frame p-6 outline-none transition hover:bg-frame-hover focus-visible:ring-2 focus-visible:ring-ring sm:p-8"
						href="https://vercel.com/font"
						rel="noopener noreferrer"
						target="_blank"
					>
						<span className="font-medium text-[40px] text-foreground leading-[1.02] tracking-[-0.03em] sm:text-[54px]">
							Show what you're building.
						</span>
						<span className="flex items-center justify-between gap-4 text-[14px]">
							<span>
								<span className="block text-foreground">Geist</span>
								<span className="block text-foreground/60">
									Everything else. Open Font License.
								</span>
							</span>
							<ArrowUpRight
								aria-hidden="true"
								className="size-5 shrink-0 text-foreground/40 transition group-hover:text-foreground"
							/>
						</span>
					</a>
				</div>
			</KitSection>

			<KitSection
				id="wallpapers"
				index="7"
				intro="For your desktop and your phone, or behind a video."
				title="Wallpapers"
			>
				<div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
					<figure className="flex flex-col rounded-3xl bg-frame p-2">
						<Image
							alt="Desktop wallpaper: the white mark in a night sky with the Milky Way over a lit city"
							className="aspect-[16/9] h-auto w-full rounded-[18px] object-cover"
							height={900}
							src={fileUrl("wallpaper/preview-desktop.webp")}
							unoptimized
							width={1600}
						/>
						<figcaption className="flex flex-col gap-2.5 px-2 pt-3 pb-2">
							<span className="text-[14px] text-foreground">
								Desktop, 3840 by 2160
							</span>
							<DownloadPills
								formats={[
									{
										label: "JPG",
										file: "wallpaper/update-night-wallpaper-desktop.jpg",
									},
								]}
								name="Desktop wallpaper"
							/>
						</figcaption>
					</figure>
					<figure className="mx-auto flex w-3/5 flex-col rounded-3xl bg-frame p-2 sm:w-full">
						<div className="relative aspect-[9/16] overflow-hidden rounded-[18px] sm:aspect-auto sm:flex-1">
							<Image
								alt="Phone wallpaper: the white mark in front of the Milky Way, with a lit city below"
								className="object-cover"
								fill
								sizes="(min-width: 640px) 25vw, 60vw"
								src={fileUrl("wallpaper/preview-phone.webp")}
								unoptimized
							/>
						</div>
						<figcaption className="flex flex-col gap-2.5 px-2 pt-3 pb-2">
							<span className="text-[14px] text-foreground">
								Phone, 1290 by 2796
							</span>
							<DownloadPills
								formats={[
									{
										label: "JPG",
										file: "wallpaper/update-night-wallpaper-phone.jpg",
									},
								]}
								name="Phone wallpaper"
							/>
						</figcaption>
					</figure>
				</div>
			</KitSection>

			<KitSection
				id="use"
				index="8"
				intro="A few rules keep the mark looking like us wherever it shows up."
				title="Using it"
			>
				<div className="grid gap-3 md:grid-cols-2">
					<div className="rounded-3xl bg-frame p-6 sm:p-8">
						<h3 className="font-display text-[30px] text-foreground leading-none">
							Please do
						</h3>
						<ul className="mt-6 flex flex-col gap-3.5">
							{DOS.map((rule) => (
								<li
									className="flex gap-3 text-[15px] text-foreground/75"
									key={rule}
								>
									<Check
										aria-hidden="true"
										className="mt-0.5 size-4 shrink-0 text-foreground"
									/>
									{rule}
								</li>
							))}
						</ul>
					</div>
					<div className="rounded-3xl bg-frame p-6 sm:p-8">
						<h3 className="font-display text-[30px] text-foreground leading-none">
							Please don't
						</h3>
						<ul className="mt-6 flex flex-col gap-3.5">
							{DONTS.map((rule) => (
								<li
									className="flex gap-3 text-[15px] text-foreground/75"
									key={rule}
								>
									<X
										aria-hidden="true"
										className="mt-0.5 size-4 shrink-0 text-foreground/45"
									/>
									{rule}
								</li>
							))}
						</ul>
					</div>
				</div>

				<div className="mt-3 flex flex-col items-start justify-between gap-6 rounded-3xl bg-[#FFDF70] p-6 text-[#181409] sm:flex-row sm:items-center sm:p-8">
					<div>
						<p className="font-display text-[34px] leading-none sm:text-[42px]">
							Need something else?
						</p>
						<p className="mt-2 max-w-md text-[15px] opacity-70">
							Ask before using the mark on things you sell, or for a format that
							is not here.
						</p>
					</div>
					<a
						className={cn(
							bigPill,
							"bg-[#181409] text-[#FFDF70] hover:opacity-85"
						)}
						href={`mailto:${CONTACT}?subject=Update%20Night%20brand%20kit`}
					>
						{CONTACT}
					</a>
				</div>
			</KitSection>
		</PageShell>
	);
}
