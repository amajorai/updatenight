import type { Metadata } from "next";
import { NewsletterClient } from "./newsletter-client";

export const metadata: Metadata = { title: "Admin - Newsletter" };

export default function AdminNewsletterPage() {
	return <NewsletterClient />;
}
