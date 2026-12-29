import Link from "next/link";
import { splitLinks } from "@/src/lib/messages";
import { ownSitePath } from "@/src/lib/own-site-path";
import { SITE_HOST } from "@/src/lib/site";

const LINK = "break-all underline decoration-current/40 underline-offset-[3px]";

/**
 * The words of a message, with its web addresses as links. A link shows its
 * whole address, so nobody is sent to a place they did not read first, and
 * nothing is loaded from it.
 */
export function MessageText({ text }: { text: string }) {
	return (
		<p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
			{splitLinks(text).map((part) => {
				if (!part.href) {
					return part.text;
				}
				// A link to our own site opens in place, like the app's own links.
				const own = ownSitePath(part.href, SITE_HOST);
				return own === null ? (
					<a
						className={LINK}
						href={part.href}
						key={part.start}
						rel="noopener noreferrer nofollow ugc"
						target="_blank"
					>
						{part.text}
					</a>
				) : (
					<Link className={LINK} href={own} key={part.start} prefetch={false}>
						{part.text}
					</Link>
				);
			})}
		</p>
	);
}
