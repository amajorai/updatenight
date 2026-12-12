import { describe, expect, test } from "bun:test";
import { oembedResponse } from "./embed";
import { oembedErrorXml, oembedXml, parseOEmbedFormat } from "./oembed-xml";

const BASE = "https://hub.example";

describe("oEmbed format", () => {
	test("json when missing, empty or json; xml when xml; anything else null", () => {
		expect(parseOEmbedFormat(null)).toBe("json");
		expect(parseOEmbedFormat("")).toBe("json");
		expect(parseOEmbedFormat("json")).toBe("json");
		expect(parseOEmbedFormat("xml")).toBe("xml");
		expect(parseOEmbedFormat("yaml")).toBeNull();
		expect(parseOEmbedFormat("xmlx")).toBeNull();
	});

	test("ignores case and surrounding spaces", () => {
		expect(parseOEmbedFormat("XML")).toBe("xml");
		expect(parseOEmbedFormat(" Xml ")).toBe("xml");
		expect(parseOEmbedFormat("JSON")).toBe("json");
	});
});

describe("oEmbed XML answer", () => {
	test("has every field of the JSON answer under one oembed root", () => {
		const answer = oembedResponse(
			{ kind: "tool", slug: "fernwright" },
			{ name: "Fernwright" },
			{ base: BASE, maxwidth: 320 }
		);
		const xml = oembedXml(answer);
		expect(xml.startsWith('<?xml version="1.0" encoding="utf-8"')).toBe(true);
		expect(xml).toContain("<oembed><version>1.0</version><type>rich</type>");
		expect(xml).toContain("<provider_name>Update Night</provider_name>");
		expect(xml).toContain("<title>Fernwright</title>");
		expect(xml).toContain("<width>320</width><height>168</height>");
		expect(xml).toContain("<cache_age>86400</cache_age></oembed>");
		expect(xml.match(/<oembed>/g)).toHaveLength(1);
	});

	test("sends the iframe code as escaped text, never as markup", () => {
		const answer = oembedResponse(
			{ kind: "tool", slug: "a" },
			{ name: '"><script>alert(1)</script>' },
			{ base: BASE }
		);
		const xml = oembedXml(answer);
		expect(xml).not.toContain("<script>");
		expect(xml).not.toContain("<iframe");
		expect(xml).toContain(
			"<html>&lt;iframe src=&quot;https://hub.example/embed/tool/a&quot;"
		);
	});

	test("errors come back as one escaped error element", () => {
		expect(oembedErrorXml("Not <found>")).toContain(
			"<error>Not &lt;found&gt;</error>"
		);
	});
});
