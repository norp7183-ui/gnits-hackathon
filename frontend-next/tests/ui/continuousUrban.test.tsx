import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ContinuousVideoPanel } from "@/components/workspaces/vision/ContinuousVideoPanel";

test("requests urban mode and renders the exact sampled frame with anonymous counts", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "session" }))
    .mockResolvedValueOnce(Response.json({
      source: "RECORDED", status: "ended", fps: 20, inference_fps: 3,
      dropped: 0, transport_drops: 0, recording_sha256: null,
      frame: { sequence: 9, jpeg: "preview", media_seconds: 1 },
      prediction: {
        sequence: 7, jpeg: "sample", origin: "REAL MODEL", review_status: "UNREVIEWED", latency_ms: 30,
        result: {
          kind: "urban_detection", model: "YOLOX-Nano", inference_ms: 18, width: 100, height: 100,
          detections: [{ label: "car", confidence: 0.8, xyxy: [1, 2, 10, 20], track_id: 1 }],
          visible_counts: { car: 1 }, tracks_started: 2,
          retained_tracks: [{ track_id: 2, label: "car", last_seen_age_seconds: .5 }],
        },
      },
    }))
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  render(<ContinuousVideoPanel />);
  fireEvent.change(screen.getByLabelText("Inference mode"), { target: { value: "urban" } });
  fireEvent.change(screen.getByLabelText("Recorded video"), {
    target: { files: [new File(["fixture"], "fixture.webm", { type: "video/webm" })] },
  });
  fireEvent.click(screen.getByText("Play recorded video"));
  const svg = await screen.findByRole("img", { name: "Sampled frame with detection boxes" });
  expect(svg.querySelector("image")?.getAttribute("href")).toBe("data:image/jpeg;base64,sample");
  expect(svg.querySelector("rect")?.getAttribute("width")).toBe("9");
  expect(screen.getByText(/Visible in sampled frame · car 1/)).toBeTruthy();
  expect(screen.getByText(/Session tracks started · 2/)).toBeTruthy();
  expect(screen.getByText(/Retained from earlier samples · 1 tracks/)).toBeTruthy();
  expect(svg.querySelectorAll("rect")).toHaveLength(1);
  expect(fetcher.mock.calls[0][0]).toContain("mode=urban");
});
