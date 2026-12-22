import { DirectoryLoading } from "@/src/components/directory/directory-loading";
import { GridLoading } from "@/src/components/route-loading";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";

export default function Loading() {
	return (
		<DirectoryLoading digest={isNewsletterPublic()}>
			<GridLoading count={8} />
		</DirectoryLoading>
	);
}
