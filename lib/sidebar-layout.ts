/** The sidebar's two sections, top to bottom. Nothing sits above or between them. */
export const SIDEBAR_SECTIONS = ["captains", "threads"] as const;

export type SidebarSection = (typeof SIDEBAR_SECTIONS)[number];

export type ShelfName = "inactive" | "snoozed" | "settled";

type Folds = Readonly<Record<string, boolean>>;

/** A section is open until the user folds it. */
export const isSectionOpen = (stored: Folds, section: SidebarSection): boolean =>
  stored[section] ?? true;

/** A shelf at the bottom of Threads stays folded until the user opens it. */
export const isShelfOpen = (stored: Folds, shelf: ShelfName): boolean =>
  stored[shelf] ?? false;

/** `stored` with `key` flipped from what is shown now. */
export const toggled = (
  stored: Folds,
  key: string,
  open: boolean,
): Record<string, boolean> => ({ ...stored, [key]: !open });
