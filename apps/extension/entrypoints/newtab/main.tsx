import React from "react";
import ReactDOM from "react-dom/client";
import { getSettings } from "@/lib/settings";
import { NewTab } from "./NewTab";

import "./style.css";

/** Chrome's own new tab page. chrome://newtab would only lead back here. */
const CHROME_NEW_TAB = "chrome://new-tab-page/";

/**
 * Chrome has no off switch for a new tab page that an extension brings, but the
 * page may send its own tab on. Firefox refuses that for its about: pages, so
 * the options page shows no switch there.
 */
async function handBack(): Promise<boolean> {
	if (import.meta.env.FIREFOX) return false;
	try {
		if ((await getSettings()).newTab) return false;
		const tab = await browser.tabs.getCurrent();
		if (tab?.id === undefined) return false;
		await browser.tabs.update(tab.id, { url: CHROME_NEW_TAB });
		return true;
	} catch {
		return false;
	}
}

void handBack().then((handedBack) => {
	if (handedBack) return;
	ReactDOM.createRoot(document.getElementById("root")!).render(
		<React.StrictMode>
			<NewTab />
		</React.StrictMode>
	);
});
