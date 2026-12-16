import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import StudioPage from "@/app/studio/page";

test("Studio sign-in, collaborator navigation and sign-out", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ name: "Veda" }))
    .mockResolvedValueOnce(Response.json({
      name: "Veda", role: "collaborator", connected: true, users: [], files: [],
      quota: { used: 8, reserved: 1, cap: 10, warning: 8 },
    }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  vi.stubGlobal("fetch", request);
  render(<StudioPage />);
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  fireEvent.change(screen.getByLabelText("Account name"), { target: { value: "Veda" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: crypto.randomUUID() } });
  fireEvent.click(screen.getByText("Sign in"));
  await screen.findByText("Storage warning threshold reached");
  expect(screen.queryByText("Administration")).toBeNull();
  fireEvent.click(screen.getByText("Training Centre"));
  expect(screen.getByText(/One training job/)).toBeTruthy();
  fireEvent.click(screen.getByText("Sign out"));
  await screen.findByText("Team sign in");
  expect(request.mock.calls[3][0]).toBe("/api/studio/logout");
});
