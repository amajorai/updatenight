import { PageLoading } from "@/src/components/route-loading";

/** A screen tall, so the footer is never in view and then pushed down when the
 * feed arrives. */
export default function Loading() {
	return (
		<div className="min-h-svh">
			<PageLoading />
		</div>
	);
}
