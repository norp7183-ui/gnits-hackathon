import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ContinuousVideoPanel } from "@/components/workspaces/vision/ContinuousVideoPanel";

test("requests water mode and displays experimental coverage with aligned previews", async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "water" }))
    .mockResolvedValueOnce(Response.json({
      source: "EMULATED", status: "ended", fps: 20, dropped: 0,
      prediction: {
        sequence: 3, media_seconds: 1, origin: "REAL MODEL", review_status: "UNREVIEWED", latency_ms: 400,
        result: {
          kind: "continuous_water_segmentation", validation: "experimental", model: { name: "SkyWater" },
          inference_ms: 300, visible_water_percent: 0,
          mask: { width: 512, height: 256, data: "mask" },
          preview: { width: 512, height: 256, data: "sample" },
        },
      },
    }))
    .mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", request);
  render(<ContinuousVideoPanel />);
  fireEvent.change(screen.getByLabelText("Inference mode"), { target: { value: "water" } });
  fireEvent.change(screen.getByLabelText("Recorded video"), {
    target: { files: [new File(["fixture"], "fixture.webm", { type: "video/webm" })] },
  });
  fireEvent.click(screen.getByText("Loopback emulator"));
  fireEvent.click(screen.getByText("Start emulator"));
  expect(await screen.findByText(/EXPERIMENTAL · Visible water 0.0%/, {}, { timeout: 15_000 })).toBeTruthy();
  expect(screen.getByAltText("Experimental visible water mask").getAttribute("src")).toBe("data:image/png;base64,mask");
  expect(screen.getByAltText("Sampled water source frame").getAttribute("src")).toBe("data:image/jpeg;base64,sample");
  expect(request.mock.calls[0][0]).toContain("mode=water");
}, 30_000);
