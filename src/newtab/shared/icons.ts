import {
  BookOpen, Briefcase, Camera, Code, Coffee, Film, Folder, Gamepad2, Globe, GraduationCap, Heart, House,
  Inbox, Leaf, Lightbulb, Music, Newspaper, Palette, Plane, Rocket, ShoppingBag, Star, TrendingUp, Zap,
  type LucideIcon,
} from 'lucide-react';

/** Icons a board can wear before its name. Keys are what gets stored. */
export const BOARD_ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase, book: BookOpen, music: Music, code: Code, star: Star, heart: Heart,
  newspaper: Newspaper, rocket: Rocket, globe: Globe, camera: Camera, shopping: ShoppingBag, school: GraduationCap,
  coffee: Coffee, film: Film, games: Gamepad2, travel: Plane, folder: Folder, idea: Lightbulb,
  trending: TrendingUp, home: House, inbox: Inbox, leaf: Leaf, palette: Palette, zap: Zap,
};

/**
 * Icon tints, shared by board icons and the app-wide icon colour. Each has a
 * shade for dark pages and a deeper one for light pages, so a tinted icon
 * keeps 3:1 against either (amber in particular vanishes on white otherwise).
 */
export const ICON_COLORS: Record<string, { label: string; dark: string; light: string }> = {
  blue: { label: 'Blue', dark: '#60a5fa', light: '#2563eb' },
  violet: { label: 'Violet', dark: '#a78bfa', light: '#7c3aed' },
  pink: { label: 'Pink', dark: '#f472b6', light: '#db2777' },
  rose: { label: 'Rose', dark: '#fb7185', light: '#e11d48' },
  orange: { label: 'Orange', dark: '#fb923c', light: '#ea580c' },
  amber: { label: 'Amber', dark: '#fbbf24', light: '#b45309' },
  green: { label: 'Green', dark: '#4ade80', light: '#16a34a' },
  teal: { label: 'Teal', dark: '#2dd4bf', light: '#0d9488' },
  slate: { label: 'Slate', dark: '#a1a1aa', light: '#52525b' },
};

/** Whether the UI is drawn dark right now. Glass is always dark whatever the
 * colour-mode attribute says (App sets both on <html>). */
export const isDarkUi = () => {
  const root = document.documentElement;
  return root.getAttribute('data-theme') === 'glass' || root.getAttribute('data-color-mode') === 'dark';
};

/** Resolves a stored colour key for the current mode; unknown/unset => undefined (use currentColor). */
export const iconColor = (key: string | undefined, isDark: boolean) =>
  key && ICON_COLORS[key] ? ICON_COLORS[key][isDark ? 'dark' : 'light'] : undefined;
