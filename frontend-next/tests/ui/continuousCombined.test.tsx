import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ContinuousVideoPanel } from "@/components/workspaces/vision/ContinuousVideoPanel";

test("shows independent urban and water samples for one emulated source", async () => {
  const prediction = { origin: "REAL MODEL", review_status: "UNREVIEWED", latency_ms: 250 };
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "both" }))
    .mockResolvedValueOnce(Response.json({
      source: "EMULATED", status: "ended", fps: 20, dropped: 0, prediction: null,
      models: {
        urban: {
          target_fps: 2, inference_fps: 1.8, completed: 6, error: null,
          prediction: { ...prediction, sequence: 8, media_seconds: 4, jpeg: "urban-frame",
            result: { kind: "urban_detection", model: "YOLOX-Nano", inference_ms: 30, width: 50, height: 50,
              detections: [{ label: "car", confidence: .8, xyxy: [1, 2, 10, 20], track_id: 1 }],
              visible_counts: { car: 1 }, tracks_started: 2 } },
        },
        water: {
          target_fps: .5, inference_fps: .5, completed: 2, error: null,
          prediction: { ...prediction, sequence: 5, media_seconds: 2,
            result: { kind: "continuous_water_segmentation", validation: "experimental",
              inference_ms: 450, model: { name: "SkyWater" }, visible_water_percent: 10,
              mask: { width: 50, height: 50, data: "mask" }, preview: { width: 50, height: 50, data: "water-frame" } } },
        },
      },
    }))
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  render(<ContinuousVideoPanel />);
  fireEvent.change(screen.getByLabelText("Inference mode"), { target: { value: "combined" } });
  fireEvent.change(screen.getByLabelText("Recorded video"), {
    target: { files: [new File(["fixture"], "fixture.webm", { type: "video/webm" })] },
  });
  fireEvent.click(screen.getByText("Loopback emulator"));
  fireEvent.click(screen.getByText("Start emulator"));
  expect(await screen.findByText(/SkyWater · Frame 5 · 2.00 s/, {}, { timeout: 15_000 })).toBeTruthy();
  expect(screen.getByText(/YOLOX-Nano · Frame 8 · 4.00 s/)).toBeTruthy();
  expect(screen.getByRole("status").textContent).toContain("EMULATED");
  expect(screen.getByRole("img", { name: "Sampled frame with detection boxes" }).querySelector("image")
    ?.getAttribute("href")).toBe("data:image/jpeg;base64,urban-frame");
  expect(screen.getByAltText("Sampled water source frame").getAttribute("src")).toBe("data:image/jpeg;base64,water-frame");
  expect(fetcher.mock.calls[0][0]).toContain("mode=combined");
}, 30_000);
