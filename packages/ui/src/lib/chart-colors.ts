/** One colour of a chart, in both themes. */
export interface ChartColor {
	dark: string;
	light: string;
}

/**
 * The colours of our charts. They are darker in light, where the bright ones
 * are too pale on a panel. Two of them side by side look alike to some people,
 * so a chart with more than one also says in words which is which.
 */
export const CHART_COLORS = {
	amber: { dark: "#f59e0b", light: "#ea580c" },
	blue: { dark: "#0ea5e9", light: "#0284c7" },
	green: { dark: "#10b981", light: "#047857" },
	rose: { dark: "#f43f5e", light: "#f43f5e" },
	violet: { dark: "#8b5cf6", light: "#8b5cf6" },
	yellow: { dark: "#fbbf24", light: "#ea580c" },
} satisfies Record<string, ChartColor>;
