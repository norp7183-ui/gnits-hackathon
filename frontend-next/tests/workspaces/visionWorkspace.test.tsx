import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { VisionWorkspace } from "@/components/workspaces/vision/VisionWorkspace";
import type {
  FramePage,
  JobResult,
  JobStatus,
  MediaLimits,
  ModelCatalog,
} from "@/lib/api/types";
import { INITIAL_AUTHORITATIVE_STATE, useAuroraStore } from "@/store/useAuroraStore";

const CATALOG: ModelCatalog = {
  default_model_id: "squeezenet_v1",
  models: [
    {
      descriptor: {
        identity: {
          name: "SqueezeNet 1.1",
          version: "1.1",
          sha256: "abc",
          execution_provider: "CPUExecutionProvider",
          model_id: "squeezenet_v1",
        },
        task: "classification",
        runtime: "onnxruntime",
        input: "224x224 RGB",
        output_schema: "ranked_classification_v1",
        output: "top-k labels",
        media_types: ["image/jpeg", "image/png", "video/mp4"],
        label_vocabulary: "ImageNet-1K",
        asset_location: "models/",
        assets: [],
        provenance: "ONNX Model Zoo",
        license: "Apache-2.0",
        validation: "baseline",
        limitations: [],
      },
      availability: "operational",
      ready_media_types: ["image/jpeg", "image/png", "video/mp4"],
    },
    {
      descriptor: {
        identity: {
          name: "SkyWater SegFormer B2",
          version: "b2",
          sha256: "def",
          execution_provider: "CPUExecutionProvider",
          model_id: "skywater_b2",
        },
        task: "segmentation",
        runtime: "onnxruntime",
        input: "512x512 RGB",
        output_schema: "semantic_segmentation_v1",
        output: "png_base64 visible_water",
        media_types: ["image/jpeg", "image/png"],
        label_vocabulary: "visible_water",
        asset_location: "models/",
        assets: [],
        provenance: "SkyWater",
        license: "Apache-2.0",
        validation: "experimental",
        limitations: [],
      },
      availability: "operational",
      ready_media_types: ["image/jpeg", "image/png"],
    },
  ],
  planned: [],
};

const LIMITS: MediaLimits = {
  image_bytes: 5 * 1024 * 1024,
  video_bytes: 50 * 1024 * 1024,
  video_duration_seconds: 60,
  video_samples: 12,
  video_decode_frames: 600,
  video_timeout_seconds: 60,
  reserve_bytes: 1024,
  water_video_samples: 8,
};

describe("Module A (Phase 5) — VisionWorkspace Media Intelligence", () => {
  beforeEach(() => {
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock-preview");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    useAuroraStore.setState({
      connectionState: "online",
      authoritative: INITIAL_AUTHORITATIVE_STATE,
      domainLoading: {
        overview: false,
        missions: false,
        fleet: false,
        coordination: false,
        coverage: false,
        simulation: false,
        media: false,
        history: false,
      },
      domainErrors: {
        overview: null,
        missions: null,
        fleet: null,
        coordination: null,
        coverage: null,
        coverageBoard: null,
        simulation: null,
        media: null,
        history: null,
      },
      drafts: {
        selectedMissionId: null,
        selectedUavId: null,
        selectedSimulationId: null,
        pendingMissionCreate: null,
      },
      staleResources: {
        missionId: null,
        uavId: null,
        simulationId: null,
        jobIds: [],
      },
    });
  });

  it("validates image files, runs async SqueezeNet classification, renders ranked predictions & SkyWater opacity viewer", async () => {
    const imageJobId = "job-img-1";
    const waterJobId = "job-water-1";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/analysis/jobs/models") {
          return new Response(JSON.stringify(CATALOG), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/analysis/jobs/limits") {
          return new Response(JSON.stringify(LIMITS), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({ count: 0, persistence: "sqlite", is_simulated: true, missions: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.startsWith("/api/analysis/jobs/image") && method === "POST") {
          const status: JobStatus = {
            job_id: imageJobId,
            media_type: "image",
            state: "queued",
            created_at: "2026-12-05T10:00:00Z",
            updated_at: "2026-12-05T10:00:00Z",
            started_at: null,
            finished_at: null,
            model: CATALOG.models[0].descriptor.identity,
            progress: {
              stage: "waiting",
              uploaded_bytes: 512,
              classified_units: 0,
              total_units: 1,
            },
            archive_requested: false,
            cancellation_requested: false,
            error: null,
            revision: 1,
          };
          return new Response(JSON.stringify(status), {
            status: 202,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/analysis/jobs/${imageJobId}` && method === "GET") {
          const doneStatus: JobStatus = {
            job_id: imageJobId,
            media_type: "image",
            state: "completed",
            created_at: "2026-12-05T10:00:00Z",
            updated_at: "2026-12-05T10:00:01Z",
            started_at: "2026-12-05T10:00:00Z",
            finished_at: "2026-12-05T10:00:01Z",
            model: CATALOG.models[0].descriptor.identity,
            progress: {
              stage: "finished",
              uploaded_bytes: 512,
              classified_units: 1,
              total_units: 1,
            },
            archive_requested: false,
            cancellation_requested: false,
            error: null,
            revision: 3,
          };
          return new Response(JSON.stringify(doneStatus), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/analysis/jobs/${imageJobId}/result`) {
          const res: JobResult = {
            job_id: imageJobId,
            archived: false,
            result: {
              analysis_id: "ana-1",
              status: "completed",
              kind: "image_classification",
              is_simulated: false,
              model: CATALOG.models[0].descriptor.identity,
              image: { format: "PNG", width: 256, height: 256, bytes: 512 },
              predictions: [
                { class_id: "n09332890", label: "lakeside", score: 0.842 },
                { class_id: "n09428293", label: "seashore", score: 0.115 },
              ],
              preprocessing_ms: 4,
              inference_ms: 19,
              total_ms: 23,
              limitations: ["Generic ImageNet labels only."],
            },
          };
          return new Response(JSON.stringify(res), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === "/api/analysis/jobs/water" && method === "POST") {
          const status: JobStatus = {
            job_id: waterJobId,
            media_type: "image",
            state: "queued",
            created_at: "2026-12-05T10:01:00Z",
            updated_at: "2026-12-05T10:01:00Z",
            started_at: null,
            finished_at: null,
            model: CATALOG.models[1].descriptor.identity,
            progress: { stage: "waiting", uploaded_bytes: 512, classified_units: 0, total_units: 1 },
            archive_requested: false,
            cancellation_requested: false,
            error: null,
            revision: 1,
          };
          return new Response(JSON.stringify(status), {
            status: 202,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/analysis/jobs/${waterJobId}`) {
          return new Response(
            JSON.stringify({
              job_id: waterJobId,
              media_type: "image",
              state: "completed",
              created_at: "2026-12-05T10:01:00Z",
              updated_at: "2026-12-05T10:01:01Z",
              started_at: "2026-12-05T10:01:00Z",
              finished_at: "2026-12-05T10:01:01Z",
              model: CATALOG.models[1].descriptor.identity,
              progress: { stage: "finished", uploaded_bytes: 512, classified_units: 1, total_units: 1 },
              archive_requested: false,
              cancellation_requested: false,
              error: null,
              revision: 2,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === `/api/analysis/jobs/${waterJobId}/result`) {
          const waterRes: JobResult = {
            job_id: waterJobId,
            archived: false,
            result: {
              analysis_id: "ana-water-1",
              kind: "water_segmentation",
              status: "completed",
              is_simulated: false,
              validation: "experimental",
              model: CATALOG.models[1].descriptor.identity,
              image: { format: "PNG", width: 256, height: 256, bytes: 512 },
              mask: {
                width: 256,
                height: 256,
                encoding: "png_base64",
                positive_class: "visible_water",
                data: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB",
              },
              preview: {
                width: 256,
                height: 256,
                encoding: "jpeg_base64",
                data: "/9j/4AAQSkZJRgABAQ==",
              },
              inference_ms: 42,
              total_ms: 45,
              limitations: ["Experimental only."],
            },
          };
          return new Response(JSON.stringify(waterRes), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    render(<VisionWorkspace />);

    await waitFor(() => {
      expect(screen.getByText(/SqueezeNet 1\.1 \(classification\)/i)).toBeTruthy();
    });

    const input = screen.getByLabelText("Select image file for classification");

    // Reject unsupported file format
    const badFile = new File(["abc"], "notes.txt", { type: "text/plain" });
    fireEvent.change(input, { target: { files: [badFile] } });
    fireEvent.click(screen.getByRole("button", { name: "Classify image" }));
    expect(screen.getByText(/Unsupported image format/i)).toBeTruthy();

    // Valid PNG -> async job -> ranked predictions
    const pngFile = new File([new Uint8Array(512)], "basin.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [pngFile] } });
    fireEvent.click(screen.getByRole("button", { name: "Classify image" }));

    await waitFor(() => {
      expect(screen.getByText(/#1 lakeside/i)).toBeTruthy();
      expect(screen.getByText("84.2%")).toBeTruthy();
      expect(screen.getByText("11.5%")).toBeTruthy();
    });

    // Switch to Experimental SkyWater Segmentation tab
    fireEvent.click(
      screen.getByRole("tab", { name: /SkyWater segmentation/i })
    );
    const waterInput = screen.getByLabelText("Segmentation media file");
    fireEvent.change(waterInput, { target: { files: [pngFile] } });
    fireEvent.click(
      screen.getByRole("button", { name: "Run experimental water mask" })
    );

    await waitFor(() => {
      expect(screen.getByAltText("SkyWater water mask overlay")).toBeTruthy();
    });

    // Opacity slider interactively adjusts overlay style.opacity
    const slider = screen.getByLabelText("Segmentation overlay opacity");
    fireEvent.change(slider, { target: { value: "40" } });
    const overlayImg = screen.getByAltText(
      "SkyWater water mask overlay"
    ) as HTMLImageElement;
    expect(overlayImg.style.opacity).toBe("0.4");
  });

  it("handles video progressive frames without duplicates, job cancellation, and 503 retry preserving selected video", async () => {
    const videoJobId = "job-vid-1";
    let failSubmitOnce = true;
    let statusCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = init?.method ?? "GET";

        if (url === "/api/analysis/jobs/models") {
          return new Response(JSON.stringify(CATALOG), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/analysis/jobs/limits") {
          return new Response(JSON.stringify(LIMITS), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "/api/missions") {
          return new Response(
            JSON.stringify({ count: 0, persistence: "sqlite", is_simulated: true, missions: [] }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.startsWith("/api/analysis/jobs/video") && method === "POST") {
          if (failSubmitOnce) {
            failSubmitOnce = false;
            return new Response(
              JSON.stringify({
                detail: {
                  code: "model_unavailable",
                  message: "ONNX Runtime unavailable on worker",
                },
              }),
              { status: 503, headers: { "Content-Type": "application/json" } }
            );
          }

          return new Response(
            JSON.stringify({
              job_id: videoJobId,
              media_type: "video",
              state: "processing",
              created_at: "2026-12-05T10:02:00Z",
              updated_at: "2026-12-05T10:02:00Z",
              started_at: "2026-12-05T10:02:00Z",
              finished_at: null,
              model: CATALOG.models[0].descriptor.identity,
              progress: {
                stage: "classifying",
                uploaded_bytes: 2048,
                classified_units: 1,
                total_units: 4,
              },
              archive_requested: false,
              cancellation_requested: false,
              error: null,
              revision: 2,
            } satisfies JobStatus),
            { status: 202, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url === `/api/analysis/jobs/${videoJobId}` && method === "GET") {
          statusCalls += 1;
          return new Response(
            JSON.stringify({
              job_id: videoJobId,
              media_type: "video",
              state: statusCalls >= 2 ? "cancelled" : "processing",
              created_at: "2026-12-05T10:02:00Z",
              updated_at: "2026-12-05T10:02:01Z",
              started_at: "2026-12-05T10:02:00Z",
              finished_at: null,
              model: CATALOG.models[0].descriptor.identity,
              progress: {
                stage: "classifying",
                uploaded_bytes: 2048,
                classified_units: 2,
                total_units: 4,
              },
              archive_requested: false,
              cancellation_requested: false,
              error: null,
              revision: 3,
            } satisfies JobStatus),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        if (url.startsWith(`/api/analysis/jobs/${videoJobId}/frames`)) {
          // Intentionally include duplicate sequence=1 across polls to verify deduplication
          const page: FramePage = {
            job_id: videoJobId,
            state: "processing",
            next_after_sequence: 2,
            total_available: 2,
            has_more: false,
            revision: 3,
            frames: [
              {
                job_id: videoJobId,
                sequence: 1,
                processed_at: "2026-12-05T10:02:01Z",
                model: CATALOG.models[0].descriptor.identity,
                provenance: "sampled_video_classification",
                is_simulated: false,
                timestamp_seconds: 0.0,
                predictions: [{ class_id: "c1", label: "viaduct", score: 0.72 }],
              },
              {
                job_id: videoJobId,
                sequence: 1,
                processed_at: "2026-12-05T10:02:01Z",
                model: CATALOG.models[0].descriptor.identity,
                provenance: "sampled_video_classification",
                is_simulated: false,
                timestamp_seconds: 0.0,
                predictions: [{ class_id: "c1", label: "viaduct", score: 0.72 }],
              },
              {
                job_id: videoJobId,
                sequence: 2,
                processed_at: "2026-12-05T10:02:02Z",
                model: CATALOG.models[0].descriptor.identity,
                provenance: "sampled_video_classification",
                is_simulated: false,
                timestamp_seconds: 2.0,
                predictions: [{ class_id: "c2", label: "valley", score: 0.61 }],
              },
            ],
          };
          return new Response(JSON.stringify(page), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }

        if (url === `/api/analysis/jobs/${videoJobId}/cancel` && method === "POST") {
          return new Response(
            JSON.stringify({
              job_id: videoJobId,
              media_type: "video",
              state: "cancelled",
              created_at: "2026-12-05T10:02:00Z",
              updated_at: "2026-12-05T10:02:02Z",
              started_at: "2026-12-05T10:02:00Z",
              finished_at: "2026-12-05T10:02:02Z",
              model: CATALOG.models[0].descriptor.identity,
              progress: {
                stage: "finished",
                uploaded_bytes: 2048,
                classified_units: 2,
                total_units: 4,
              },
              archive_requested: false,
              cancellation_requested: true,
              error: null,
              revision: 4,
            } satisfies JobStatus),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    render(<VisionWorkspace />);

    fireEvent.click(screen.getByRole("tab", { name: /Video analysis & jobs/i }));

    const mp4File = new File([new Uint8Array(2048)], "survey.mp4", {
      type: "video/mp4",
    });
    const vidInput = screen.getByLabelText("Select video file for classification");
    fireEvent.change(vidInput, { target: { files: [mp4File] } });

    // First attempt returns 503 -> Retry appears cleanly while file stays selected
    fireEvent.click(
      screen.getByRole("button", { name: "Start video analysis job" })
    );
    await waitFor(() => {
      expect(screen.getByText(/ONNX Runtime unavailable on worker/i)).toBeTruthy();
      expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
    });

    // Click Retry -> succeeds 202 and streams 2 deduplicated frames
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => {
      expect(
        screen.getByText(/Progressive frame timeline \(2 arrived\)/i)
      ).toBeTruthy();
      expect(screen.getByText(/viaduct \(72%\)/i)).toBeTruthy();
      expect(screen.getByText(/valley \(61%\)/i)).toBeTruthy();
    });

    // Cancel job updates status cleanly
    fireEvent.click(screen.getByRole("button", { name: "Cancel job" }));
    await waitFor(() => {
      expect(screen.getByText(/cancelled · finished/i)).toBeTruthy();
    });
  });
});
