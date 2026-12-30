"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { loginHref } from "@/src/components/community/thread/thread-model";

const never = () => () => undefined;
const queryHere = () => window.location.search;
const noQuery = () => "";

/**
 * "Sign in", back to the page it stands on. The query (a search, filters)
 * joins in the browser, so the page around it can stay static.
 */
export function SignInLink({
	className,
	onClick,
}: {
	className?: string;
	onClick?: () => void;
}) {
	const pathname = usePathname() ?? "/";
	const query = useSyncExternalStore(never, queryHere, noQuery);
	return (
		<Link
			className={className}
			href={loginHref(pathname + query)}
			onClick={onClick}
		>
			Sign in
		</Link>
	);
}
