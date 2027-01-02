"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SECONDARY_ACTION } from "@/src/components/gallery/gallery-classes";
import { pendingReturnPath } from "@/src/lib/pending-action";

/**
 * The way on when there is nothing to pick from: a new account that came here
 * from a press on a page still gets back to it, and it is done there.
 */
export function OnwardLink() {
	const [path, setPath] = useState<string | null>(null);
	useEffect(() => {
		setPath(pendingReturnPath());
	}, []);
	if (!path) {
		return null;
	}
	return (
		<p className="mt-4 text-center">
			<Link className={SECONDARY_ACTION} href={path}>
				Back to the page you were on
			</Link>
		</p>
	);
}
