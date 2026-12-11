import {
  BookOpen,
  Folder,
  House,
  LayoutGrid,
  type LucideIcon,
  Newspaper,
  Search,
  Trophy,
  User,
  Users,
} from "lucide-react";

/**
 * The picture of each section, by its app path, as the app's rail and tab
 * bar draw them (apps/web/src/components/shell/site-rail.tsx).
 */
const ICONS: Record<string, LucideIcon> = {
  "/": House,
  "/directory": LayoutGrid,
  "/news": Newspaper,
  "/projects": Folder,
  "/talent": Users,
  "/events": Trophy,
  "/search": Search,
  "/docs": BookOpen,
  "/login": User,
};

export function navIcon(path: string): LucideIcon {
  return ICONS[path] ?? LayoutGrid;
}
