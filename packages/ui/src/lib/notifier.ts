/** Toast calls a shared component makes; each app passes the toast library it uses. */
export interface Notifier {
	error: (title: string, description?: string) => void;
	success: (title: string, description?: string) => void;
}
