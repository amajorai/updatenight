// biome-ignore lint/performance/noNamespaceImport: React namespace needed for both useEffect and useLayoutEffect
import * as React from "react";

const useIsomorphicLayoutEffect =
	typeof window === "undefined" ? React.useEffect : React.useLayoutEffect;

export { useIsomorphicLayoutEffect };
