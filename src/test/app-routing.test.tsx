import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
  it.each([
    ["/seatly/auth", "/auth/"],
    ["/seatly/auth/user", "/auth/user"],
    ["/seatly/auth/organizer", "/auth/organizer"],
    ["/seatly/auth/admin", "/auth/admin"],
    ["/seatly/reset-password", "/reset-password"],
    ["/seatly/organizer", "/_authenticated/organizer"],
    ["/seatly/events/11111111-1111-4111-8111-111111111111", "/events/$eventId"],
  ])("matches %s under the GitHub Pages base path", (pathname, id) => {
    const router = createRouter({
      basepath: "/seatly/",
      history: createMemoryHistory({ initialEntries: [pathname] }),
      routeTree,
      context: { queryClient: new QueryClient() },
    });
    expect(router.matchRoutes(router.latestLocation).at(-1)?.routeId).toBe(id);
  });
});
