import { DirectoryLoading } from "@/src/components/directory/directory-loading";
import { DirectoryListLoading } from "@/src/components/route-loading";
import { isNewsletterPublic } from "@/src/lib/newsletter-public";

export default function Loading() {
	return (
		<DirectoryLoading digest={isNewsletterPublic()}>
			<DirectoryListLoading />
		</DirectoryLoading>
	);
}
