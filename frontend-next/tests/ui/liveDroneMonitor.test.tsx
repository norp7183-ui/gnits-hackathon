import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { LiveDroneMonitor } from "@/components/workspaces/vision/LiveDroneMonitor";

const source = "REAL_E88_USB_MIRROR";
const snapshot = { source, source_id: "e88", session_id: "ledger", status: "running", active: true,
  fps: 10, inference_fps: 4, error: null, inference_error: null,
  frame: { sequence: 12, age_ms: 50 }, prediction: { sequence: 10 } };
const sample = { source, source_id: "e88", session_id: "ledger", origin: "REAL MODEL", sequence: 10,
  latency_ms: 48, annotated_jpeg: "jpeg", result: { kind: "urban_detection", model: "YOLOX-Nano",
    inference_ms: 20, detections: [{ label: "person", confidence: .59, track_id: 1 }],
    tracks_started: 7, retained_tracks: [{ track_id: 2 }] } };

test("delayed start displays the backend annotation, then clears it on an occlusion and allows reconnect", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "e88" }))
    .mockResolvedValueOnce(Response.json(snapshot))
    .mockResolvedValueOnce(Response.json(sample))
    .mockResolvedValueOnce(Response.json({ ...snapshot, status: "failed", active: false, frame: null,
      prediction: null, error: "GUARDIAN-USB-Mirror is occluded" }))
    .mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetcher);
  render(<LiveDroneMonitor />);
  fireEvent.click(screen.getByText("Start Live E88"));
  expect(fetcher).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
  expect(fetcher.mock.calls[0][0]).toBe("/api/video/continuous/e88");
  expect(fetcher.mock.calls[2][0]).toBe("/api/video/continuous/e88/annotated");
  expect(screen.getByRole("img").getAttribute("src")).toBe("data:image/jpeg;base64,jpeg");
  expect(screen.getByText("10.0 FPS")).toBeTruthy();
  expect(screen.getByText("59.0%")).toBeTruthy();
  expect(screen.getByText("Anonymous session track #1", { exact: false })).toBeTruthy();
  expect(screen.getByText("Detections in sample").parentElement?.textContent).toBe("Detections in sample1");
  expect(screen.getByText("Active tracks (visible + retained)").parentElement?.textContent).toBe("Active tracks (visible + retained)2");
  expect(screen.getByText("Estimated unique session tracks").parentElement?.textContent).toBe("Estimated unique session tracks7");
  await act(async () => { await vi.advanceTimersByTimeAsync(500); });
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.getByText("Capture interrupted")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("occluded");
  expect((screen.getByText("Start Live E88") as HTMLButtonElement).disabled).toBe(false);
  fireEvent.click(screen.getByText("Stop Live E88"));
  expect(fetcher.mock.calls.at(-1)?.[1].method).toBe("DELETE");
});
