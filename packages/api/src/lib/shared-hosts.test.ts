import { expect, test } from "bun:test";
import {
	domainCovers,
	isFreeMail,
	isUnprovableHost,
	onSharedHost,
	parentDomains,
} from "./shared-hosts.ts";

test("a proof covers its domain and the subdomains below it", () => {
	expect(domainCovers("acme.com", "acme.com")).toBe(true);
	expect(domainCovers("acme.com", "www.Acme.com")).toBe(true);
	expect(domainCovers("acme.com", "app.acme.com")).toBe(true);
	expect(domainCovers("app.acme.com", "acme.com")).toBe(false);
	expect(domainCovers("acme.com", "app.acme.com.")).toBe(true);
	expect(domainCovers("acme.com", "notacme.com")).toBe(false);
});

test("on a hosting platform only the full subdomain counts", () => {
	for (const host of ["github.io", "vercel.app", "netlify.app", "pages.dev"]) {
		expect(domainCovers(host, `ada.${host}`)).toBe(false);
		expect(domainCovers(`ada.${host}`, `ada.${host}`)).toBe(true);
		expect(domainCovers(`ada.${host}`, `bob.${host}`)).toBe(false);
		// Some platforms have a region in between: customers sit below that.
		expect(domainCovers(`eu.${host}`, `bob.eu.${host}`)).toBe(false);
		expect(isUnprovableHost(host)).toBe(true);
		expect(isUnprovableHost(`ada.${host}`)).toBe(false);
		expect(onSharedHost(`ada.${host}`)).toBe(true);
	}
	// The platform itself may still prove its own site.
	expect(domainCovers("vercel.app", "vercel.app")).toBe(true);
	expect(onSharedHost("acme.com")).toBe(false);
});

test("a site where people only have a path cannot be proven", () => {
	expect(isUnprovableHost("github.com")).toBe(true);
	expect(isUnprovableHost("acme.com")).toBe(false);
});

test("the domains above a host stop before the last part", () => {
	expect(parentDomains("a.b.acme.com")).toEqual([
		"a.b.acme.com",
		"b.acme.com",
		"acme.com",
	]);
});

test("free mail is known, with its country versions", () => {
	for (const domain of ["gmail.com", "yahoo.co.uk", "hotmail.fr", "qq.com"]) {
		expect(isFreeMail(domain)).toBe(true);
	}
	expect(isFreeMail("acme.com")).toBe(false);
	expect(isFreeMail("live.acme.com")).toBe(false);
});
