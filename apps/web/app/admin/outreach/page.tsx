import type { Metadata } from "next";
import { fetchOutreachAction } from "./actions";
import { OutreachPage } from "./outreach-client";

export const metadata: Metadata = { title: "Outreach" };

export default async function AdminOutreachRoute() {
	const load = await fetchOutreachAction();
	return <OutreachPage initial={load} />;
}
