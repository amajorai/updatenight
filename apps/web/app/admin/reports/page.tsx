import { isAdminViewer } from "../viewer";
import { fetchReportsAction } from "./actions";
import { ReportsList } from "./reports-client";

export default async function AdminReportsPage() {
	// Nothing for a visitor: the layout redirects or shows its notice.
	if (!(await isAdminViewer())) {
		return null;
	}
	const items = await fetchReportsAction("open");
	return <ReportsList items={items} />;
}
