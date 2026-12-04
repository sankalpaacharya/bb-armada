import type { ReactNode } from "react";

import { FOCUS_RING, SECTION_TITLE } from "@/lib/styles";
import { cn } from "@/lib/utils";
import { Disclosure } from "./disclosure";

/**
 * A section heading with its actions beside it, never inside it. The title
 * and count fold the section; the actions stay put either way.
 */
export function SectionHeader({
  title,
  count,
  open,
  onToggle,
  actions,
}: {
  title: string;
  count?: number;
  open: boolean;
  onToggle: () => void;
  actions?: ReactNode;
}) {
  return (
    <div className="relative flex h-8 items-center justify-between gap-2 px-1">
      <h2 className={cn("m-0 flex min-w-0", SECTION_TITLE)}>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={cn(
            "group/section flex h-6 min-w-0 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-left",
            FOCUS_RING,
          )}
        >
          <span className="truncate transition-colors group-hover/section:text-foreground">
            {title}
          </span>
          {count === undefined ? null : (
            <span
              aria-hidden="true"
              className="text-2xs font-normal tabular-nums text-muted-foreground"
            >
              {count}
            </span>
          )}
          <Disclosure open={open} />
        </button>
      </h2>
      {actions}
    </div>
  );
}

/** The thin rule between the sidebar's two sections. */
export function SectionDivider() {
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      className="mx-2.5 h-px shrink-0 bg-sidebar-border/70"
    />
  );
}

export function Note({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p className={cn("px-2.5 py-1.5 text-sm text-muted-foreground", className)}>
      {children}
    </p>
  );
}
