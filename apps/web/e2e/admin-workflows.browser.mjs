import { after, before, describe, it } from "node:test";
import {
	onlyFlows,
	selectedFlowCount,
	startBrowserFixture,
	stopBrowserFixture,
} from "./admin-workflows.fixture.mjs";
import { registerAccessFlows } from "./admin-workflows.flows-access.mjs";
import { registerAdminOperationFlows } from "./admin-workflows.flows-admin-ops.mjs";
import { registerAuthDialogFlows } from "./admin-workflows.flows-auth-dialog.mjs";
import { registerCheckoutFlows } from "./admin-workflows.flows-checkout.mjs";
import { registerCommunityFlows } from "./admin-workflows.flows-community.mjs";
import { registerDiscoveryFlows } from "./admin-workflows.flows-discovery.mjs";
import { registerEntryFlows } from "./admin-workflows.flows-entries.mjs";
import { registerGridFlows } from "./admin-workflows.flows-grids.mjs";
import { registerLibraryAccountFlows } from "./admin-workflows.flows-library-account.mjs";
import { registerOrganizationFlows } from "./admin-workflows.flows-organizations.mjs";
import { registerPublicFlows } from "./admin-workflows.flows-public.mjs";

describe("admin controls", () => {
	before(startBrowserFixture, { timeout: 90_000 });
	after(stopBrowserFixture);

	registerAccessFlows();
	registerOrganizationFlows();
	registerCommunityFlows();
	registerEntryFlows();
	registerGridFlows();
	registerAdminOperationFlows();
	registerDiscoveryFlows();
	registerLibraryAccountFlows();
	registerPublicFlows();
	registerAuthDialogFlows();
	registerCheckoutFlows();

	if (onlyFlows.length > 0 && selectedFlowCount === 0) {
		it("rejects unmatched WEB_E2E_ONLY values", () => {
			throw new Error(
				`No browser flow title matched WEB_E2E_ONLY=${onlyFlows.join(",")}`
			);
		});
	}
});
