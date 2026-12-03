# System diagnostics

Measured at starting checkpoint `422ff27ba542db6ace6e605374df16c9ce4e02c7`. These are single-host observations for the bounded audited workload. See [system verification](SYSTEM_VERIFICATION.md) for browser, backup and recovery evidence.

## Runtime and bounded probe

Windows 11 build 26200, Intel Core i5-13420H, 12 logical CPUs, CPython 3.14.0 and SQLite 3.50.4. NVIDIA reported an RTX 3050 Laptop GPU with 6,144 MiB and driver 610.91. The locally staged ONNX Runtime 1.32.0 exposes CPU and Azure providers. The verified inference session used CPU. No GPU inference or training was run. PyAV 17.1.0 reported bundled libavcodec 62.28.101 and libavformat 62.12.101.

One fresh Uvicorn worker bound an ephemeral loopback port, with an isolated SQLite file and scratch folder. A serial client measured end-to-end wall time. An in-worker ASGI wrapper recorded process CPU time and working set at request completion via Windows GetProcessMemoryInfo. Native process CPU time is summed across threads and quantized by the OS. One initial probe accidentally measured the Windows virtual environment launcher for RAM and CPU. Those samples were discarded and replaced by in-worker measurements. No dependencies or production code were modified for the probe.

| Workload | Client wall time | Server CPU time | Current / cumulative peak RAM |
| --- | ---: | ---: | ---: |
| Launch to first successful health | 1,661 ms | — | 102.79 / 102.79 MiB at first health |
| Five subsequent health requests | 2.1–27.0 ms | 0–15.6 ms | 102.82–103.07 MiB current |
| Cold model readiness | 55.0 ms | 62.5 ms | 120.42 / 131.87 MiB |
| Warm model readiness | 19.6 ms | Below timer granularity | 120.48 / 131.87 MiB |
| Existing JPEG, archive enabled | 242.3 ms | 187.5 ms | 132.72 / 266.18 MiB |
| Existing MP4, five samples, archive enabled | 232.1 ms | 218.8 ms | 132.87 / 266.18 MiB |
| Existing WebM, ten samples, archive enabled | 5,031.1 ms | 5,031.2 ms | 134.07 / 266.18 MiB |
| List three archive entries | 8.5 ms | 15.6 ms | 134.66 / 266.18 MiB |
| Controlled shutdown after stop signal | 351.5 ms | — | Exit 0 |

The WebM consumed roughly one CPU core equivalent averaged over that request. This is process CPU time over wall time, not host-wide utilization. The maximum staged upload was 12,852,742 bytes for WebM, and MP4 staged 714,904 bytes. Scratch was empty after processing. SQLite grew from 147,456 to 155,648 bytes after three archives, an 8 KiB increase. Integrity was `ok`, with zero foreign-key violations. Owned temporary directories were removed after graceful stop. Performance under concurrency, startup on other machines, abrupt process death, large inputs and full offline startup were outside this probe.

## Storage and tracked inventory

The starting checkout had 111 tracked files using 854,486 Git blob bytes. Tracked `src/` used 179,242 bytes, `frontend/` 75,627, `tests/` 143,657 and `scripts/` 54,663. Runtime directory inventories include caches and use logical byte lengths. Nested figures and hard links should not be added as separate physical allocations.

| Path or artifact | Bytes at inventory |
| --- | ---: |
| `.git` | 2,423,267 |
| `.venv` | 410,654,586 |
| `.tmp/phase8a` staged vision/runtime and fixtures | 130,686,901 |
| `.tmp/phase8c` decoder and fixtures | 86,122,750 |
| `.tmp/reviewer-c-verification` browser scratch and media hard links | 225,762,782 logical |
| `data/raw` total | 307,495,483 |
| EuroSAT ZIP within raw | 94,658,721 |
| Drone originals within raw | 212,836,762 |
| `data/processed` total | 430,482,744 |
| Reviewer B ZIP within processed | 212,863,872 |
| Reviewer C ZIP within processed | 212,869,485 |
| `logs` | 129,366 |
| `.pytest_cache` | 14,907 |
| Default database and designated backups | Absent |

The staged model and publisher-named copy are each 4,956,208 bytes and hash-identical. The 31,675-byte synset mapping also matches the application pin. Keep canonical weights and needed handoffs. Consider removing confirmed redundant copies only after the operator approves. No destructive cleanup was performed. The measured project files do not explain previously reported system-wide fluctuations. C: had about 57.59 GB free at entry and remained above 20 GB.

## Installed packages and advisories

`pip check` passed. The base declarations are minimum versions, so they do not reproduce the installed transitive environment. The optional media requirements pin Pillow 13.0.0, NumPy 2.5.5, ONNX Runtime 1.32.0 and PyAV 17.1.0. The observed environment, including staged wheels, contains these package/version pairs:

```text
altair==6.3.0 annotated-doc==0.0.7 annotated-types==0.8.0 anyio==4.16.0 attrs==26.1.0 av==17.1.0
branca==0.8.2 certifi==2026.11.20 charset-normalizer==3.5.3 click==8.5.1 colorama==0.4.6
fastapi==0.165.0 flatbuffers==25.12.19 folium==1.0.0 h11==0.16.0 httpcore==1.0.9 httptools==0.9.0 httpx==0.29.0
idna==3.20 iniconfig==2.3.1 itsdangerous==2.2.0 jinja2==3.1.6 jsonschema==4.26.0 jsonschema-specifications==2025.9.1
markupsafe==3.0.4 narwhals==2.29.0 numpy==2.5.5 onnxruntime==1.32.0 opentelemetry-api==1.45.2 packaging==26.4
pandas==3.1.1 pillow==13.0.0 pip==26.3 pluggy==1.7.0 protobuf==7.36.2 pyarrow==26.0.1 pydantic==2.14.4
pydantic_core==2.50.5 pydeck==0.9.3 pygments==2.21.0 pytest==9.2.0 python-dateutil==4.0.0 python-dotenv==1.2.4
python-multipart==0.0.34 pyyaml==6.0.4 referencing==0.37.0 requests==2.34.2 rpds-py==2026.9.1 starlette==1.10.0
streamlit==1.67.0 streamlit-folium==0.28.1 typing-inspection==0.4.5 typing_extensions==4.16.0 tzdata==2026.6
urllib3==2.8.0 uvicorn==0.55.0 watchdog==7.1.1 watchfiles==1.3.0 websockets==17.4 xyzservices==2026.9.1
```

An [OSV exact-version batch query](https://google.github.io/osv.dev/post-v1-querybatch/) returned no matches for the 60 PyPI pairs and no unconsumed pagination tokens. Only public package names and versions were queried. This evidence does not cover bundled native libraries, the OS, browser, unknown advisories or future versions. The [FFmpeg security register](https://ffmpeg.org/security.html) is available separately. Exact wheel-to-upstream native patch provenance was not independently mapped this milestone. No packages were installed or changed.
