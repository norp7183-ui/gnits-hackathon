# Phase 8E.2B bounded drone pilot

The acquisition and preparation run produced five stills and two clips from six conservative source groups. All seven are exploratory. The collection exercises the preparation workflow and covers four proposed scene categories. It has no human-verified labels or usable training, development, independent image or independent video partitions. EuroSAT remains supplementary and was preserved.

## Sources and permissions

The [source inventory](scripts/drone_pilot_sources.json) records each creator's item page, original download URL, attribution, license, grouping, provenance, verified download size and local SHA-256. The two WebM files also matched the publishers' recorded SHA-1. Original creator descriptions remain linked as source annotations. No source supplies formal pilot class or frame labels. Keep originals in ignored local storage. When sharing CC BY or CC BY-SA items, credit the listed creator, link the source and license, identify modifications and apply share-alike where required.

| Local original and source | Attribution and license | Size and use |
| --- | --- | --- |
| [Olivenhain reservoir](https://commons.wikimedia.org/wiki/File:Dji_fly_20241017_110444_988_1729188550426_photo_optimized~2%281%29.jpg) | Themacuniverse, CC BY-SA 4.0 | 2,998,839 bytes, 4000×2250, proposed water |
| [Rice Planting Aerial](https://commons.wikimedia.org/wiki/File:Rice_Planting_Aerial.jpg) | Wann Majaw, CC0 1.0 | 5,066,013 bytes, 4000×2250, proposed agriculture |
| [Brend Black Forest](https://commons.wikimedia.org/wiki/File:20211219-Brend-DJI_0090.jpg) | Thomas Berwing, CC BY-SA 4.0 | 9,108,922 bytes, 5464×3640, proposed forest/vegetation |
| [Chapultepec](https://commons.wikimedia.org/wiki/File:Chapultepec,_Naturaleza_y_Cultura_1.jpg) | ProtoplasmaKid / Wikimedia Commons, CC BY-SA 4.0 | 8,577,545 bytes, 4025×2264, mixed vegetation/facilities |
| [Xochimilco](https://commons.wikimedia.org/wiki/File:Im%C3%A1genes_a%C3%A9reas_del_Centro_de_Xochimilco_-_12.jpg) | ProtoplasmaKid / Wikimedia Commons, CC BY-SA 4.0 | 9,173,839 bytes, 4032×2268, proposed built-up. Grouped conservatively with Chapultepec. |
| [Lynch Park flight](https://commons.wikimedia.org/wiki/File:Drone_flight_over_park.webm) | ThePlatypusofDoom, CC BY-SA 4.0 | 9,638,987 bytes, 33.20 s, 1280×720, WebM VP8, mixed park |
| [Daily Drone Rapsfeld](https://commons.wikimedia.org/wiki/File:Deutsche_Welle_-_Daily_Drone_-_Rapsfeld.webm) | Deutsche Welle, CC BY 4.0 | 68,224,867 bytes, 40.36 s, 1920×1080, WebM VP9, proposed agriculture at clip level |

The [Wisconsin River film](https://commons.wikimedia.org/wiki/File:Flying_over_the_Wisconsin_River_Valley.webm) was rejected because the creator describes helicopter capture. The [Indiana wheat clip](https://commons.wikimedia.org/wiki/File:Aerial_Crop_Scouting_Winter_Wheat_with_UAV.webm) was rejected because the 332.5 MB original exceeds the video budget and the imported license review remained pending. The temporary public CDN rate limit cleared before the successful bounded original downloads.

| Annotation candidate | Remaining gate |
| --- | --- |
| [UAVVaste](https://github.com/PUTvision/UAVVaste) litter boxes/masks | Publisher tooling links to item sources. Confirm selected image and annotation permissions, byte sizes and acquisition groups before fetching. |
| [UAVid](https://research.utwente.nl/en/datasets/uavid-dataset/) tree/vegetation and built-surface masks | CC BY-NC-SA 4.0. Exact standalone sequence subset, total bytes and privacy screening remain open. |
| [FLAME 2](https://open.clemson.edu/all_data/3250/) smoke/fire labels | One prescribed burn, paired RGB/IR labels and very large originals. No rights-verified bounded RGB excerpt or independent event yet. |
| [FloodNet](https://github.com/BinaLab/FloodNet-Supervised_v1.0) flood/water segmentation | CDLA-Permissive-1.0. Selected image/mask byte totals and grouping within Hurricane Harvey remain unverified. |
| [RescueNet](https://github.com/BinaLab/RescueNet-A-High-Resolution-Post-Disaster-UAV-Dataset-for-Semantic-Segmentation) visible damage masks | Authors list CC BY-NC-ND. Verify exact subset delivery and artifact terms, and keep Hurricane Michael captures together for event holdout. |
| [OpenEarthMap](https://zenodo.org/records/7223446) land-cover masks | Listed 9.1 GB ZIP exceeds the pilot cap. A separately downloadable, rights-cleared subset with platform provenance remains unverified. |

No media were acquired from those annotation datasets. Validated environmental bounding boxes, masks and progressive visual intelligence remain planned. Scene-level proposals provide no localization ground truth.

## Preparation and review

Use the existing project Python with Pillow and the previously staged Phase 8C PyAV runtime and NumPy. If PyAV is already importable, no environment override is needed. The utility checks inventory budgets, fails unsafe names or inconsistent group allocation, hashes files, checks available publisher hashes, decodes originals and writes a deterministic JSON manifest to a new path. The pilot run used no media archive or extracted files.

```powershell
$env:PYTHONPATH = (Resolve-Path '.tmp/phase8c/decoder').Path
.\.venv\Scripts\python.exe scripts/prepare_drone_pilot.py scripts/drone_pilot_sources.json data/raw/drone-pilot-v1 data/processed/drone-pilot-v1/manifest-recheck.json
Get-FileHash data/processed/drone-pilot-v1/manifest*.json -Algorithm SHA256
```

Canonical local output is `data/processed/drone-pilot-v1/manifest.json`. The manifest contains source metadata, SHA-256, decoder metadata, proposals and exclusions. Exact hash and sampled 64-bit dHash comparisons flagged zero pair candidates at Hamming distance ≤2. This screen samples four frames per clip and can miss related material. Keep all frames grouped with their original flight or source video and expand near-duplicate review before sealing any independent holdout.

The still proposals are water 1, forest/vegetation 1, agriculture 1 and built-up 1. The fifth still is mixed. Clip proposals are agriculture 1 and mixed 1. There are five proposed labels, two unlabeled mixed originals and zero verified labels. The local `review.csv` separates proposals from decisions. Two reviewers should independently label each sample using the four-class dominance rule or mark mixed/uncertain, then resolve disagreements while preserving both initial decisions. Leave the reviewed records local. A new capture must have a distinct source group and pass rights, duplicate and split checks before being counted for validation.

PyAV 17.1.0 decoded 664 VP8 frames and 1,009 VP9 frames. Sampled source-relative PTS were 0, 10, 20 and 30 seconds for both clips, with last frame PTS at 33.15 and 40.32 seconds. All decoded timestamps were nondecreasing. The original Rapsfeld clip exceeds the current 24 MiB upload bound and remains usable for local preparation. No upload API or inference test was run on either clip. Keep clip-level labels separate from timestamp-level annotations.

## Resource and reproducibility evidence

The original files total 112,789,012 bytes (34,925,158 stills and 77,863,854 video). The manifest is 9,893 bytes and the blank review worksheet is 1,090 bytes, for 112,799,995 bytes of persistent local pilot data. No derived media or disk video scratch was written. A manifest replacement briefly staged a single 9,893-byte copy. Windows reported 126,423,040 bytes peak working set in the repeat preparation process. Both inventory orders produced the same manifest and an independent repeat matched the canonical SHA-256 `251c7d47a59878c1c531dbd9b918d61e20a1753b4eea5231629bf22c60a68bc0`. The EuroSAT archive still matches its published MD5.

The drive had 77.40 GB free at entry and 56.68 GB at the closeout inventory. Both readings exceed the 20 GB reserve. Drive-wide changes exceeded the size of the pilot and remain unexplained.

## Readiness and next gate

The next data step is manual review plus a bounded follow-up of public sources in distinct groups, starting with additional water, forest and built-up locations, and clips from unrelated sites. Build separate training and development pools and hold back independent drone stills and videos before model selection. No physical drone, paid source or larger archive is required by this plan. Phase 8E.3 still requires explicit approval and a sufficient reviewed data split. The [frontend handoff](AI_DRONE_ROADMAP.md#backend-contracts-and-frontend-handoff) remains applicable.
