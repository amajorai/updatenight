import {
  BookOpen,
  FolderKanban,
  House,
  LayoutGrid,
  type LucideIcon,
  Newspaper,
  Search,
  Trophy,
  User,
  Users,
} from "lucide-react";

/** The picture of each section, by its address, as the app's rail draws them. */
const ICONS: Record<string, LucideIcon> = {
  "/": House,
  "/directory": LayoutGrid,
  "/news": Newspaper,
  "/projects": FolderKanban,
  "/talent": Users,
  "/events": Trophy,
  "/search": Search,
  "/docs": BookOpen,
  "/login": User,
};

export function NavIcon({
  active,
  className,
  href,
}: {
  active: boolean;
  className: string;
  href: string;
}) {
  const Icon = ICONS[href] ?? LayoutGrid;
  return (
    <Icon
      aria-hidden="true"
      className={className}
      strokeWidth={active ? 2.4 : 1.75}
    />
  );
}
