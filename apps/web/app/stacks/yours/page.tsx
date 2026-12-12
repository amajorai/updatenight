import type { Metadata } from "next";
import { YourStack } from "@/src/components/stacks/your-stack";
import { NO_INDEX } from "@/src/lib/site";

export const metadata: Metadata = {
	robots: NO_INDEX,
	title: "Your stack",
	description:
		"The tools you picked, ready to hand to your coding agent or share.",
};

export default function YourStackPage() {
	return <YourStack />;
}
