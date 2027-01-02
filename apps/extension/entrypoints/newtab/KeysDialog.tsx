import { Fragment, useEffect, useRef } from "react";
import { capsOf, KEYS } from "@/lib/newtab-keys";
import { Icon } from "../popup/Icon";

const MAC = /Mac/.test(navigator.platform);

/** One way to press a shortcut, as key caps. */
function Caps({ keys }: { keys: string }) {
	return capsOf(keys, MAC).map((press, index) => (
		<Fragment key={press.join()}>
			{index > 0 && <span className="nt-then">then</span>}
			{press.map((cap) => (
				<kbd key={cap} className="nt-key">
					{cap}
				</kbd>
			))}
		</Fragment>
	));
}

/** The list behind "?". The browser's own dialog keeps the focus and gives it back. */
export function KeysDialog({ onClose }: { onClose: () => void }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const close = () => dialog.current?.close();

	useEffect(() => {
		if (!dialog.current?.open) dialog.current?.showModal();
	}, []);

	return (
		<dialog
			ref={dialog}
			className="nt-dialog"
			aria-labelledby="nt-keys"
			onClose={onClose}
			onClick={(event) => event.target === dialog.current && close()}
			onKeyDown={(event) => {
				if (event.key !== "?") return;
				// Else the page opens the list again at once.
				event.preventDefault();
				close();
			}}
		>
			<div className="nt-dialog-body">
				<div className="nt-dialog-head">
					<h2 id="nt-keys">Keyboard shortcuts</h2>
					<button type="button" className="icon-btn" aria-label="Close" onClick={close}>
						<Icon name="x" size={16} />
					</button>
				</div>
				<dl className="nt-keys">
					{KEYS.map(({ id, keys, label }) => (
						<div key={id}>
							<dt>{label}</dt>
							<dd>
								{keys.map((one) => (
									<Caps key={one} keys={one} />
								))}
							</dd>
						</div>
					))}
				</dl>
			</div>
		</dialog>
	);
}
