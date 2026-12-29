import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { TAG } from "@/src/components/gallery/gallery-classes";
import { MATCHES_HREF } from "./job-list";

/** Next to the open to work tag of your own profile: on to the jobs that fit. */
export function JobMatchesTag() {
	return (
		<Link
			className={`${TAG} outline-none transition-colors hover:bg-frame-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring`}
			href={MATCHES_HREF}
		>
			Jobs that fit you
			<ArrowUpRight aria-hidden="true" className="size-3.5" />
		</Link>
	);
}
