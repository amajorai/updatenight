/*
 * The docs home sits in the app's shell like every docs page: the rail, the
 * footer and the tab bar come from the root layout, so this layout adds
 * nothing of its own.
 */
export default function Layout({ children }: LayoutProps<"/">) {
  return children;
}
