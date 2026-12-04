// @vitest-environment jsdom
import type {
  PluginSidebarProject,
  PluginSidebarThread,
} from "@get-bb/plugin-sdk/app";
import { renderSlot } from "@get-bb/plugin-sdk/testing/app";
import { act, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ArmadaList } from "../components/armada-list";

const now = Date.now();

const project: PluginSidebarProject = {
  id: "proj_a",
  name: "Alpha",
  isPersonal: false,
  href: "/p/proj_a",
  settingsHref: "/p/proj_a/settings",
} as PluginSidebarProject;

const thread = (id: string, title: string): PluginSidebarThread =>
  ({
    id,
    projectId: project.id,
    title,
    titleFallback: null,
    displayTitle: title,
    parentThreadId: null,
    lifecycleOwnerThreadId: null,
    sourceThreadId: null,
    sectionId: null,
    originKind: null,
    originPluginId: null,
    providerId: "claude-code",
    status: "idle",
    hasPendingInteraction: false,
    activity: {
      workflows: 0,
      backgroundAgents: 0,
      backgroundCommands: 0,
      planMode: 0,
      goals: 0,
    },
    indicator: "none",
    indicatorLabel: null,
    isUnread: false,
    isPinned: false,
    pinnedAt: null,
    pinSortKey: null,
    isArchived: false,
    archivedAt: null,
    href: `/t/${id}`,
    isHidden: false,
    host: null,
    createdAt: now - 60_000,
    updatedAt: now - 60_000,
    latestAttentionAt: now - 60_000,
    environment: {
      id: null,
      name: null,
      branchName: null,
      path: null,
      isWorktree: null,
      providerId: null,
      workspaceDisplayKind: null,
    },
  }) as unknown as PluginSidebarThread;

const render = () =>
  renderSlot(
    { component: ArmadaList },
    {
      activeThreadId: null,
      activeProjectId: null,
      isCompactViewport: false,
      onNavigate: () => {},
      searchQuery: "",
    },
    {
      sidebarThreads: {
        status: "ready",
        projects: [project],
        threads: [thread("t1", "Active one"), thread("t2", "Snoozed one")],
      },
      rpc: {
        captains_list: () => [],
        folders_list: () => [],
        parks_list: () => [
          { threadId: "t2", kind: "snoozed", at: now - 1000, until: now + 3_600_000 },
        ],
        parks_evaluate: () => ({ changed: [] }),
        captain_supervisors: () => [],
        project_logos: () => ({}),
      },
    },
  );

/** Node's own `localStorage` shadows jsdom's, so each test gets a fresh map. */
const memoryStorage = (): Storage => {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
};

beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Armada sidebar layout", () => {
  it("shows exactly two sections, Captains then Threads, with a divider between", async () => {
    const { container } = render();
    const root = container.firstElementChild!;
    await waitFor(() =>
      expect(root.querySelector('section[aria-label="Threads"] ul')).not.toBeNull(),
    );
    const children = Array.from(root.children).map(
      (el) => el.getAttribute("aria-label") ?? el.getAttribute("role"),
    );
    expect(children).toEqual(["Captains", "separator", "Threads"]);
  });

  it("keeps the shelves inside Threads, folded until opened", async () => {
    const { container } = render();
    const threads = () =>
      container.querySelector('section[aria-label="Threads"]')!;
    await waitFor(() =>
      expect(threads().querySelector('section[aria-label="Snoozed"]')).not.toBeNull(),
    );
    const shelf = threads().querySelector('section[aria-label="Snoozed"]')!;
    const toggle = shelf.querySelector("button[aria-expanded]")!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(shelf.querySelector("ul")).toBeNull();
    act(() => fireEvent.click(toggle));
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(shelf.querySelector("ul")).not.toBeNull();
  });

  it("folds each section from its header and remembers it", async () => {
    const { container } = render();
    const header = (name: string) =>
      container.querySelector(
        `section[aria-label="${name}"] h2 button[aria-expanded]`,
      )!;
    expect(header("Captains").getAttribute("aria-expanded")).toBe("true");
    expect(header("Threads").getAttribute("aria-expanded")).toBe("true");
    act(() => fireEvent.click(header("Threads")));
    expect(header("Threads").getAttribute("aria-expanded")).toBe("false");
    expect(header("Captains").getAttribute("aria-expanded")).toBe("true");
    expect(JSON.parse(localStorage.getItem("armada/sections")!)).toEqual({
      threads: false,
    });
    cleanup();
    const again = render();
    expect(
      again.container
        .querySelector('section[aria-label="Threads"] h2 button[aria-expanded]')!
        .getAttribute("aria-expanded"),
    ).toBe("false");
  });

  it("puts each section's controls in its own header", async () => {
    const { container } = render();
    const captains = container.querySelector('section[aria-label="Captains"]')!;
    const threads = container.querySelector('section[aria-label="Threads"]')!;
    const headerOf = (section: Element) => section.firstElementChild!;
    expect(
      headerOf(captains).querySelector('[aria-label="New captain or folder"]'),
    ).not.toBeNull();
    expect(
      headerOf(threads).querySelector('[aria-label^="Threads from"]'),
    ).not.toBeNull();
  });
});
