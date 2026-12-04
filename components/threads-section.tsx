import { useMemo, type ReactNode } from "react";
import type {
  PluginSidebarProject,
  PluginSidebarThread,
  PluginSidebarThreadsState,
} from "@get-bb/plugin-sdk/app";

import type { CrewActions } from "@/hooks/use-crew-actions";
import type { ParkActions } from "@/hooks/use-park-actions";
import { useProjectLogos } from "@/hooks/use-project-logos";
import type { CaptainEntry, ThreadEntry } from "@/lib/model";
import {
  ALL_PROJECTS,
  countByProject,
  toggleScope,
  type ThreadScope,
} from "@/lib/scope";
import { HEADER_ACTION, SECTION_TEXT } from "@/lib/styles";
import { cn } from "@/lib/utils";
import type { Choice } from "./choice-list";
import { Collapse } from "./collapse";
import { Dropdown } from "./dropdown";
import { addToCaptainItems, makeCaptainItem, parkItems } from "./menu-items";
import { Note, SectionHeader } from "./section";
import { ThreadCard } from "./thread-card";
import type { OpenThread } from "./thread-link";

export function ThreadsSection({
  entries,
  scoped,
  shelvedCount,
  projects,
  scope,
  onScope,
  status,
  activeThreadId,
  open,
  onToggleOpen,
  parkActions,
  captains,
  crewActions,
  onOpen,
  onAdopt,
  shelves,
}: {
  /** Every active entry, for the picker's counts. */
  entries: readonly ThreadEntry[];
  /** The active entries within the scope. */
  scoped: readonly ThreadEntry[];
  /** Shelved entries within the scope, so an empty list can say where they went. */
  shelvedCount: number;
  /** Pickable projects, in picker order. */
  projects: readonly PluginSidebarProject[];
  scope: ThreadScope;
  onScope: (scope: ThreadScope) => void;
  status: PluginSidebarThreadsState["status"] | "loading-captains";
  activeThreadId: string | null;
  /** Whether the section shows its threads and shelves; remembered across reloads. */
  open: boolean;
  onToggleOpen: () => void;
  parkActions: ParkActions;
  /** The captains a thread can join. */
  captains: readonly CaptainEntry[];
  crewActions: CrewActions;
  onOpen: OpenThread;
  onAdopt: (thread: PluginSidebarThread) => void;
  /** The Inactive, Snoozed and Settled shelves, folded under the list. */
  shelves: ReactNode;
}) {
  const counts = useMemo(() => countByProject(entries), [entries]);
  const logos = useProjectLogos();
  const chosenNames = scope.flatMap((id) => {
    const name = projects.find((project) => project.id === id)?.name;
    return name === undefined ? [] : [name];
  });
  const scopeName =
    chosenNames.length === 0
      ? null
      : chosenNames.length === 1
        ? chosenNames[0]
        : `${chosenNames[0]} +${chosenNames.length - 1}`;
  const choices: Choice<string | null>[] = [
    { id: null, label: "All projects", icon: "Layers", count: entries.length },
    ...projects.map((project) => ({
      id: project.id,
      label: project.name,
      icon: "Folder",
      image: logos[project.id],
      count: counts.get(project.id) ?? 0,
    })),
  ];

  return (
    <section aria-label="Threads" className="flex min-w-0 flex-col gap-1">
      <SectionHeader
        title="Threads"
        count={scoped.length}
        open={open}
        onToggle={onToggleOpen}
        actions={
          <Dropdown
            label="Show threads from"
            triggerLabel={`Threads from ${scopeName ?? "All projects"}`}
            choices={choices}
            isSelected={(id) =>
              id === null ? scope.length === 0 : scope.includes(id)
            }
            onPick={(id) =>
              onScope(id === null ? ALL_PROJECTS : toggleScope(scope, id))
            }
            multiselectable
            keepOpen={(id) => id !== null}
            align="end"
            triggerClassName={cn(
              HEADER_ACTION,
              "flex h-6 w-auto max-w-[60%] min-w-0 gap-1 px-1.5",
              SECTION_TEXT,
            )}
            panelClassName="w-56 max-w-[calc(100%-0.5rem)]"
            listClassName="max-h-64 overflow-y-auto"
          >
            <span className="min-w-0 truncate">
              {scopeName ?? "All projects"}
            </span>
          </Dropdown>
        }
      />
      <Collapse open={open}>
        {status === "loading" || status === "loading-captains" ? (
          <Note>Loading threads…</Note>
        ) : status === "error" && entries.length === 0 ? (
          <Note>Could not load threads</Note>
        ) : scoped.length === 0 && shelvedCount > 0 ? null : scoped.length === 0 ? (
          <Note>
            {scopeName === null
                ? "No threads yet"
                : chosenNames.length === 1
                  ? `No threads in ${scopeName} yet.`
                  : "No threads in these projects yet."}
          </Note>
        ) : (
          <ul aria-label="Threads" className="m-0 flex flex-col gap-0.5 p-0">
            {scoped.map((entry) => (
              <ThreadCard
                key={entry.thread.id}
                entry={entry}
                active={entry.thread.id === activeThreadId}
                showProject={scope.length !== 1}
                parkActions={parkActions}
                inline={[
                  ...(entry.adoptable
                    ? [makeCaptainItem(() => onAdopt(entry.thread))]
                    : []),
                  ...addToCaptainItems(entry, captains, (captainId) =>
                    crewActions.add(entry.thread.id, captainId),
                  ),
                  ...parkItems(entry, parkActions),
                ]}
                onOpen={onOpen}
              />
            ))}
          </ul>
        )}
        {shelves}
      </Collapse>
    </section>
  );
}
