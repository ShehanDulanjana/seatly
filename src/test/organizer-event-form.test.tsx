import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EventForm } from "@/features/seatly/event-form";
import type { EventForEdit } from "@/features/seatly/database";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  getPublicUrl: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    storage: {
      from: () => ({
        upload: mocks.upload,
        remove: mocks.remove,
        getPublicUrl: mocks.getPublicUrl,
      }),
    },
  },
}));

const userId = "11111111-1111-4111-8111-111111111111";
const existing: EventForEdit = {
  id: "22222222-2222-4222-8222-222222222222",
  title: "Existing event",
  description: "Bookable show",
  category: "Music",
  venue: "Original hall",
  city: "Colombo",
  starts_at: "2099-01-01T16:45:00Z",
  image_key: "default",
  cover_path: `${userId}/original.png`,
  edit_version: 1,
  rows: 2,
  seats_per_row: 3,
  layout_locked: true,
  has_confirmed_bookings: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockResolvedValue({ data: existing.id, error: null });
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockResolvedValue({ error: null });
  mocks.getPublicUrl.mockImplementation((path: string) => ({
    data: { publicUrl: `https://example.test/${path}` },
  }));
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:preview"),
  });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
});

function renderForm(event?: EventForEdit) {
  const queryClient = new QueryClient();
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      {event ? (
        <EventForm userId={userId} existing={event} onClose={onClose} />
      ) : (
        <EventForm userId={userId} />
      )}
    </QueryClientProvider>,
  );
  return onClose;
}

function fillNewEvent() {
  const entries = {
    Title: "Test show",
    Category: "Music",
    Venue: "Hall",
    City: "Colombo",
    Description: "A show in Colombo",
    "Date (Asia/Colombo)": "2099-01-02",
    "Time (Asia/Colombo)": "10:00",
  };
  for (const [label, value] of Object.entries(entries)) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
}

function selectPhoto(type = "image/png", name = "cover.png") {
  const file = new File(["test image file"], name, { type });
  fireEvent.change(screen.getByLabelText("Choose cover photo"), { target: { files: [file] } });
  return file;
}

describe("Event form cover photos", () => {
  it("publishes with a fallback when no photo is selected", async () => {
    renderForm();
    fillNewEvent();
    fireEvent.click(screen.getByRole("button", { name: "Publish event" }));
    await waitFor(() =>
      expect(mocks.rpc).toHaveBeenCalledWith(
        "seatly_publish_event",
        expect.objectContaining({ p_cover_path: null }),
      ),
    );
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("previews and uploads a photo only on publish", async () => {
    renderForm();
    fillNewEvent();
    const file = selectPhoto();
    expect(screen.getByAltText("Cover photo preview")).toHaveAttribute("src", "blob:preview");
    expect(mocks.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Publish event" }));
    expect(screen.getByRole("button", { name: "Publishing…" })).toBeDisabled();
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(1));
    const [path] = mocks.upload.mock.calls[0]!;
    expect(path).toMatch(new RegExp(`^${userId}/[0-9a-f-]+\\.png$`));
    expect(mocks.upload).toHaveBeenCalledWith(path, file, {
      contentType: "image/png",
      upsert: false,
    });
    expect(mocks.rpc).toHaveBeenCalledWith(
      "seatly_publish_event",
      expect.objectContaining({ p_cover_path: path }),
    );
  });

  it("rejects unsupported files without uploading", () => {
    renderForm();
    selectPhoto("image/gif", "cover.gif");
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a JPG, PNG, or WebP photo.");
    expect(screen.queryByAltText("Cover photo preview")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish event" })).toBeDisabled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("allows 5 MB exactly and rejects a photo above the limit", () => {
    renderForm();
    const choose = screen.getByLabelText("Choose cover photo");
    fireEvent.change(choose, {
      target: {
        files: [new File([new Uint8Array(5 * 1024 * 1024)], "max.webp", { type: "image/webp" })],
      },
    });
    expect(screen.getByRole("button", { name: "Publish event" })).toBeEnabled();
    fireEvent.change(choose, {
      target: {
        files: [
          new File([new Uint8Array(5 * 1024 * 1024 + 1)], "too-large.jpg", { type: "image/jpeg" }),
        ],
      },
    });
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a photo up to 5 MB.");
    expect(screen.getByRole("button", { name: "Publish event" })).toBeDisabled();
  });

  it("keeps the draft and allows retry after an upload failure", async () => {
    renderForm();
    fillNewEvent();
    selectPhoto();
    mocks.upload.mockResolvedValueOnce({ error: { message: "Network error" } });
    fireEvent.click(screen.getByRole("button", { name: "Publish event" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't upload the cover photo.");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Publish event" })).toBeEnabled(),
    );
    expect(screen.getByLabelText("Title")).toHaveValue("Test show");
    expect(screen.getByAltText("Cover photo preview")).toBeVisible();
    expect(mocks.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Publish event" }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(1));
  });

  it("cleans up only the unused replacement after a failed edit", async () => {
    const onClose = renderForm(existing);
    expect(screen.getByLabelText("Time (Asia/Colombo)")).toHaveValue("22:15");
    expect(screen.getByLabelText("Rows")).toBeDisabled();
    expect(screen.getByAltText("Cover photo preview")).toHaveAttribute(
      "src",
      `https://example.test/${existing.cover_path}`,
    );
    selectPhoto();
    mocks.rpc.mockResolvedValueOnce({ error: { message: "Could not save" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save");
    const [path] = mocks.upload.mock.calls[0]!;
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledExactlyOnceWith([path]));
    expect(path).not.toBe(existing.cover_path);
    expect(screen.getByLabelText("Title")).toHaveValue(existing.title);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("requires confirmation before changing a booked event's venue and can remove its cover", async () => {
    const onClose = renderForm(existing);
    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));
    fireEvent.change(screen.getByLabelText("Venue"), { target: { value: "New hall" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alertdialog")).toBeVisible();
    expect(mocks.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm and save" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mocks.rpc).toHaveBeenCalledWith(
      "seatly_update_event",
      expect.objectContaining({
        p_event_id: existing.id,
        p_venue: "New hall",
        p_confirm_schedule_change: true,
        p_cover_path: null,
      }),
    );
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith([existing.cover_path]);
  });
});
