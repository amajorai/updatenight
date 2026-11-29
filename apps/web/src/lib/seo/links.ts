/**
 * rel of a link that leaves the site. Catalog and community links are
 * shared by users, so they carry "ugc nofollow"; a paid placement carries
 * "sponsored" instead. Both open in a new tab without an opener.
 */
export function outboundRel({ sponsored }: { sponsored?: boolean } = {}) {
	return sponsored
		? "sponsored noopener noreferrer"
		: "ugc nofollow noopener noreferrer";
}
