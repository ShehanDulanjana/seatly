import { createFileRoute, redirect } from "@tanstack/react-router";
import { accountRoleOptions, managedEventsOptions, pageHead } from "@/features/seatly/data";
import { OrganizerDashboard } from "@/features/seatly/organizer-dashboard";

export const Route = createFileRoute("/_authenticated/organizer")({
  beforeLoad: async ({ context }) => {
    const role = await context.queryClient.fetchQuery(accountRoleOptions(context.userId));
    if (role === "attendee") throw redirect({ to: "/" });
    return { role };
  },
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(managedEventsOptions(context.userId)),
  head: () => pageHead("Event dashboard · Seatly", "Manage Seatly events and view seat counts."),
  component: DashboardPage,
});

function DashboardPage() {
  const { role, userId } = Route.useRouteContext();
  return <OrganizerDashboard key={userId} userId={userId} role={role} />;
}
