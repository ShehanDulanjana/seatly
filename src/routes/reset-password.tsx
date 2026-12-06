import { createFileRoute } from "@tanstack/react-router";
import { pageHead } from "@/features/seatly/data";
import { ResetPasswordForm } from "@/features/seatly/reset-password-form";

export const Route = createFileRoute("/reset-password")({
  head: () =>
    pageHead(
      "Reset your password · Seatly",
      "Securely set a new password for your Seatly account.",
    ),
  component: ResetPasswordForm,
});
