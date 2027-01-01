import { describe, expect, test } from "bun:test";
import {
	countryToSend,
	VISITOR_COUNTRY_HEADER,
	visitorCountry,
} from "./visitor-country";

const seen = (country: string) => new Headers({ "cf-ipcountry": country });

describe("the visitor's country", () => {
	test("is the one our proxy saw", () => {
		expect(countryToSend(seen("SG"))).toBe("SG");
		expect(visitorCountry(seen("SG"))).toBe("SG");
	});

	test("is the one the web server names, not that of the web server", () => {
		const headers = seen("DE");
		headers.set(VISITOR_COUNTRY_HEADER, "MY");
		expect(visitorCountry(headers)).toBe("MY");
		headers.set(VISITOR_COUNTRY_HEADER, countryToSend(new Headers()));
		expect(visitorCountry(headers)).toBeNull();
	});

	test("is not known for anything but two letters", () => {
		for (const other of ["XX", "T1", "", "Singapore", "$ne"]) {
			expect(countryToSend(seen(other))).toBe("XX");
			expect(visitorCountry(seen(other))).toBeNull();
		}
		expect(visitorCountry(new Headers())).toBeNull();
	});
});
