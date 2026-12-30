import { describe, expect, test } from "bun:test";
import { useQuery } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryProvider } from "./query-provider";

/** Starts from what the server loaded, as the admin's Reports page does. */
function Loaded({ text }: { text: string }) {
	const { data } = useQuery({
		initialData: text,
		queryFn: () => text,
		queryKey: ["loaded"],
	});
	return <p>{data}</p>;
}

const page = (text: string) =>
	renderToStaticMarkup(
		<QueryProvider>
			<Loaded text={text} />
		</QueryProvider>
	);

describe("the query client of a page drawn on the server", () => {
	test("a second request does not get the answers of the first", () => {
		expect(page("two reports")).toBe("<p>two reports</p>");
		expect(page("no reports")).toBe("<p>no reports</p>");
	});
});
