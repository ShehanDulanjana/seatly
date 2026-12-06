import { z } from "zod";

export const loginOptions = {
  user: { label: "User Login", path: "/auth/user", role: "attendee" },
  organizer: { label: "Organizer Login", path: "/auth/organizer", role: "organizer" },
  admin: { label: "Admin Login", path: "/auth/admin", role: "admin" },
} as const;

export type LoginKind = keyof typeof loginOptions;

export const loginSearch = z.object({
  next: z.string().optional(),
  mode: z.literal("forgot").optional(),
});
