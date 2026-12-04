"""Measure the offline SkyWater adapter with the staged Blackfoot WebM."""

import argparse
import hashlib
import json
import os
import shutil
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from time import perf_counter, process_time
from unittest.mock import patch

from src.image_analysis import ImageAnalysis, ImageLimits, SqueezeNet
from src.video_analysis import VideoAnalysis, VideoLimits
from src.water_segmentation import ASSET, WaterSegmentation

ROOT = Path(__file__).resolve().parents[1]
VIDEO_HASH = "7ce31ae1371923daa95550b98e4e69dd59b0e3d8c355a936efb84d7307d0a279"


def peak_working_set():
    if sys.platform != "win32":
        import resource

        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return peak if sys.platform == "darwin" else peak * 1024

    import ctypes as ct
    from ctypes import wintypes as win

    class Counters(ct.Structure):
        _fields_ = [("size", win.DWORD), ("faults", win.DWORD), ("peak_working_set", ct.c_size_t),
                    ("remaining", ct.c_size_t * 7)]

    current_process = ct.windll.kernel32.GetCurrentProcess
    current_process.restype = win.HANDLE
    get_memory = ct.windll.psapi.GetProcessMemoryInfo
    get_memory.argtypes = [win.HANDLE, ct.POINTER(Counters), win.DWORD]
    counters = Counters(size=ct.sizeof(Counters))
    if not get_memory(current_process(), ct.byref(counters), counters.size):
        raise ct.WinError()
    return counters.peak_working_set


class ProfiledVideo(VideoAnalysis):
    def sample(self, *args, **kwargs):
        result = super().sample(*args, **kwargs)
        self.decode_ms = result.decoding_ms
        self.prepare_encode_ms = result.preprocessing_ms
        return result


class ProfiledWater(WaterSegmentation):
    def __init__(self, path):
        super().__init__(path)
        self.timings = {}

    def measure(self, name, operation, *args):
        started = perf_counter()
        result = operation(*args)
        self.timings[name] = self.timings.get(name, 0) + (perf_counter() - started) * 1000
        return result

    def ready(self):
        return self.measure("load_ms", super().ready)

    def prepare(self, rgb):
        return self.measure("preprocess_ms", super().prepare, rgb)

    def postprocess(self, logits, width, height):
        return self.measure("postprocess_ms", super().postprocess, logits, width, height)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, choices=range(2, 6), default=3)
    parser.add_argument("--threads", type=int, choices=(1, 2, 4), help="Override intra-op threads for this probe only.")
    args = parser.parse_args()
    os.environ["DATA_STORE"] = "memory"
    from src.app import configure_staged_media_runtimes

    configure_staged_media_runtimes(ROOT)
    import onnxruntime as ort

    model_dir = ROOT / "data/local/models"
    source = ROOT / "data/local/water-demo/Blackfoot-River-Drone-Shot.webm"
    with source.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != VIDEO_HASH:
            raise SystemExit("Blackfoot benchmark media failed hash verification.")

    create_session = ort.InferenceSession

    def session_with_threads(graph, *, sess_options, providers):
        if args.threads is not None:
            sess_options.intra_op_num_threads = args.threads
        return create_session(graph, sess_options=sess_options, providers=providers)

    print(json.dumps({"runtime": ort.__version__, "available_providers": ort.get_available_providers(),
                      "logical_cpus": os.cpu_count(), "video_sha256": VIDEO_HASH, "interval_seconds": 2,
                      "intra_op_threads_override": args.threads}), flush=True)
    with patch.object(ort, "InferenceSession", session_with_threads):
        benchmark(args.runs, model_dir, source)


def benchmark(runs, model_dir, source):
    water = ProfiledWater(model_dir / ASSET)
    images = ImageAnalysis(SqueezeNet(model_dir), ImageLimits())
    with TemporaryDirectory(dir=ROOT / "data/local", prefix="water-benchmark-") as scratch:
        video = ProfiledVideo(images, VideoLimits(), Path(scratch))
        for repetition in range(runs):
            water.timings.clear()
            first = []
            started, cpu_started = perf_counter(), process_time()

            def published(frame, model):
                if not first:
                    first.append((perf_counter() - started) * 1000)

            with source.open("rb") as original, video.open_upload() as upload:
                shutil.copyfileobj(original, upload)
                result = water.segment_video(video, upload, source.stat().st_size, 2, Event(),
                                             on_frame=published, acquire_model=None)
            wall, cpu = perf_counter() - started, process_time() - cpu_started
            print(json.dumps({"run": repetition + 1, "cold_session": repetition == 0,
                              **water.timings, "decode_ms": video.decode_ms,
                              "conversion_and_encoding_ms": video.prepare_encode_ms - water.timings["preprocess_ms"]
                              - water.timings["postprocess_ms"], "inference_ms": result.inference_ms,
                              "worker_ms": result.total_ms, "scratch_to_result_ms": wall * 1000,
                              "first_result_ms": first[0], "cpu_one_core_percent": 100 * cpu / wall,
                              "peak_working_set_bytes": peak_working_set(),
                              "provider": result.model.execution_provider,
                              "pts": [frame.timestamp_seconds for frame in result.frames],
                              "mask_sha256": [hashlib.sha256(frame.mask.data.encode("ascii")).hexdigest()
                                              for frame in result.frames]}), flush=True)
        if any(Path(scratch).iterdir()):
            raise SystemExit("Benchmark scratch files remain.")


if __name__ == "__main__":
    main()
