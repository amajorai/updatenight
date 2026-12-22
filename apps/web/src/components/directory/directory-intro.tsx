import type { ReactNode } from "react";

/** The landing spotlight's line under the heading. */
export const LANDING_SUBTITLE =
	"Tools, agent skills, MCP servers and component libraries shared by the Update Night community.";

/** The place and the frame of the Directory's spotlight. */
export const SPOTLIGHT_PLACE = "mb-12 pt-2 sm:mb-16 sm:pt-8";
export const SPOTLIGHT_FRAME = "-mx-4 rounded-none sm:mx-0 sm:rounded-3xl";
/** The intro slide: the words, then the pictures beside or under them. */
export const INTRO_GRID =
	"grid h-full grid-cols-1 gap-6 p-6 sm:p-9 md:grid-cols-[minmax(0,7fr)_minmax(0,6fr)] md:gap-9";

/**
 * The words of the Directory's intro. The loading state shows the same ones
 * before the list is read, so the page's largest text does not wait for it.
 */
export function IntroText({
	children,
	digest,
	subtitle,
	total,
}: {
	/** The digest signup, under the words. */
	children?: ReactNode;
	digest: boolean;
	subtitle: string;
	total?: number;
}) {
	return (
		<div className="flex flex-col justify-center">
			<p className="inline-flex h-8 w-fit items-center gap-2 rounded-full bg-background/70 px-3.5 text-[13px] text-foreground/65">
				<span aria-hidden="true" className="size-2 rounded-full accent-drift" />
				Directory
				{total ? (
					<>
						<span aria-hidden="true" className="text-foreground/25">
							/
						</span>
						{total.toLocaleString("en-US")} picks
					</>
				) : null}
			</p>
			<h1 className="mt-6 font-display font-normal text-[44px] text-foreground leading-[0.98] tracking-[-0.02em] sm:text-[60px] lg:text-[68px]">
				Find your next <br className="hidden sm:block" />
				<span className="whitespace-nowrap text-foreground/55">
					favourite tool.
				</span>
			</h1>
			<p className="mt-5 max-w-md text-[15px] text-foreground/60 leading-relaxed sm:text-base">
				{subtitle}
				{digest && " One short email a week with the best of them."}
			</p>
			{children}
		</div>
	);
}
