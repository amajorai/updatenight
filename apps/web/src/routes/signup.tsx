import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import SignUpForm from "@/components/sign-up-form";

export const Route = createFileRoute("/signup")({
	validateSearch: z.object({ redirect: z.string().optional() }),
	component: RouteComponent,
});

function RouteComponent() {
	return <SignUpForm />;
}
