# Phase 8E.2A overhead RGB dataset plan

Drone captures are primary. The accepted EuroSAT acquisition and 300/100 exploratory split remain unchanged as supplementary evidence. The NAIP proposal below is optional and historical. See the [current dataset matrix and acquisition gate](AI_DRONE_ROADMAP.md#dataset-qualification).

See the [bounded drone pilot results and reviewer instructions](AI_DRONE_PILOT.md#continuation-and-review-package). The continued collection provides provisional groups for all four drone partitions. No partition is accepted before independent review and reconciliation.

The sections below preserve the approved selection and preparation plan. Phase 8E.2B execution evidence is recorded separately at the end of this document. The four-class pilot is one part of [AURORA's broader scope](MASTER_REQUIREMENTS.md).

The [8E.2B.1 aerial qualification](AI_AERIAL_QUALIFICATION.md) records exact NAIP catalog candidates, the unresolved acquisition checks, the review workflow, and the proposed Phase 8E.3 environment. It supersedes earlier estimates of the available disk space.

## Candidate screening

| Candidate and version | Geometry, imagery and labels | Access, rights and storage | Splits, geography and pilot fit |
| --- | --- | --- | --- |
| **EuroSAT RGB v2**, Helber, Bischke, Dengel and Borth. [Publisher archive](https://zenodo.org/records/7711810) · [2019 paper](https://doi.org/10.1109/JSTARS.2019.2918242) | Sentinel-2 European satellite land-cover patches, optical RGB JPEG, 64 × 64 pixels at roughly 10 m RGB GSD. 27,000 items and ten labels, roughly 2,000–3,000 per label as reported. Class folders encode image-level labels. | Publisher explicitly lists **MIT** for the record and asks users to observe Sentinel data terms. Training and redistribution are subject to retaining the applicable notice and Copernicus attribution. RGB archive **94.7 MB**, publisher MD5 `f46e308c4d50d4bf32fedad2d3d62f3b`. Extracted size unverified. Budget 0.25 GB for extracted JPEGs and overhead. The 2.1 GB multispectral archive is unnecessary. | Paper reports benchmarking splits. A geographically grouped split or usable per-item group IDs in the RGB archive were not verified. Geography and scale differ from oblique and UAV imagery. **Primary development candidate.** |
| **NWPU-RESISC45 original benchmark**, Cheng, Han and Lu. [Author dataset page](https://gcheng-nwpu.github.io/#Datasets) · [2017 paper](https://doi.org/10.1109/JPROC.2017.2675998) | RGB overhead scene tiles from Google Earth imagery, 256 × 256 in the paper; varied resolutions and global scenes. 31,500 items, 45 folder labels and 700 per class. Good coverage for lake/river, forest, farmland and residential scenes. | Author lists **CC BY-NC 4.0** and citation requirement. Noncommercial training only under applicable terms. Check source-imagery rights and notices before redistribution. Author links OneDrive and Baidu. Original archive and extracted sizes remain unverified. Require publisher or selected archive metadata and budget before requesting approval. | Reported benchmark train/test ratios are distinct from a geographic split. No reliable per-chip location/source groups verified. **Conditional noncommercial fallback**, subject to bounded access and rights. |
| **UC Merced Land Use original 2010 release**, Yang and Newsam. [Official lab page](https://vision.ucmerced.edu/datasets/) · [Authors' paper](https://faculty.ucmerced.edu/snewsam/papers/Yang_ACMGIS10_BagOfVisualWords.pdf) | 2,100 RGB tiles, 21 labels and 100 per class. 256 × 256 pixels, 1 ft GSD. Labeled USGS urban-area aerial orthoimagery from multiple US areas. River is the clearest water proxy, agriculture and forest are represented, and residential/building classes cover built-up. | Authors identify public-domain source imagery and release labeled chips for research. The lab links the legacy host. A versioned archive license, redistribution terms and exact storage were not confirmed. Treat it as a possible research comparator and confirm access and annotation rights before use. | Paper uses benchmark partitions. No official group-safe split or reliable original tile IDs confirmed. Limited water variety and urban collection bias. |
| **AID original benchmark**, Xia et al. [Publisher project](https://captain-whu.github.io/AID/) · [2017 paper](https://doi.org/10.1109/TGRS.2017.2685945) | Google Earth multi-source RGB overhead scenes, 600 × 600 tiles. Paper reports about 0.5–8 m GSD. 10,000 samples across 30 classes, roughly 200–400 per class, specialist scene labels. Multiple countries and seasons. Pond and river, forest, farmland and built-up labels fit the taxonomy. | Official links to OneDrive and Baidu. Explicit asset-specific license, training and redistribution rights and official archive/extracted size remain unverified. Do not acquire for the pilot without resolving this. | Publisher reports 20% and 50% benchmark training ratios. Per-item location or grouping metadata not verified. More diversity but higher source-rights and storage uncertainty. |
| **Targeted NAIP collection**, USDA/USGS with item identities to be fixed in 8E.2B. [USGS collection](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip) | Orthorectified aerial RGB tiles, historically 1 m and typically 0.6 m since 2018, with some 0.3 m products. US growing-season coverage. Tile identity, year and area permit grouping. No pre-labeled pilot scenes or fixed item count. Use reviewed 256–512 px RGB crops. | Prefer source items expressly marked U.S. public domain with agency credit. Confirm item terms and access. Clip selection determines size. Budget capped extraction or bounded public tiles/crops only. No full mosaic. | **Independent aerial test proposal.** Select ≥3 distinct source groups per class across different areas, avoiding neighboring tiles and repeat captures. Test only after the model and mapping are locked. Still aerial rather than UAV evidence. |

Detailed per-class counts for exact distributions, source IDs, actual usable labels, extraction sizes and publisher checksums beyond the verified items above are acquisition gates. Satellite-only performance cannot establish aerial or UAV accuracy. A model pretrained on any proposed test source or overlapping region invalidates independence until checked. Keep AID and NWPU out of the same independent split unless provenance and overlap are resolved.

## Source labels and pilot taxonomy

Retain each publisher's class and map to a separate pilot class. Proposed dominance rule for independently reviewed chips is **at least 60% of visible valid area** in one class with interpretable context. Two reviewers resolve disagreement before freezing test labels. Reject ambiguous or unreviewable chips from training and preserve representative mixed or unsupported cases as a separate test slice. Log every exclusion and its reason. Shoreline mixed with significant built-up land, pasture without clearly cultivated context, diffuse vegetation and narrow roads without built-up dominance are not forced into a class.

| Pilot class | EuroSAT candidate labels | NWPU fallback | UC Merced / AID comparators |
| --- | --- | --- | --- |
| Water | River, SeaLake after review | Lake, River after review | River / Pond, River |
| Forest or vegetation | Forest. HerbaceousVegetation only with label review. | Forest, with Meadow withheld for ambiguity | Forest, Chaparral after review / Forest |
| Agriculture | AnnualCrop, PermanentCrop. Pasture withheld. | CircularFarmland, RectangularFarmland | Agricultural / Farmland |
| Built-up | Residential, Industrial. Highway withheld. | DenseResidential, MediumResidential, CommercialArea, IndustrialArea | Buildings and residential classes / Commercial and residential classes |

**Minimal pilot:** Aim for 400 development chips (75 training and 25 validation per class), 120 independently reviewed aerial test chips (30 per class), plus 30 unsupported or mixed scenes. Each test class needs at least three independent source groups. **Expanded pilot:** Up to 1,600 development chips (300 training and 100 validation per class), 240 independent test chips (60 per class) and 60 unsupported scenes. These are targets, not selected records. Reduce scope or label the experiment exploratory if grouped counts cannot be met. The pilot cannot claim broad UAV validity without independent licensed UAV imagery.

## Reproducible preparation after approval

1. Record exact source, rights and redistribution notes, DOI/version, checksum, timestamp, access conditions and measured storage. Verify publisher MD5 where supplied and record local SHA-256. Reject a mismatched artifact. Set caps for approved bytes and extraction.
2. Keep originals read-only. Validate archive paths, file counts and expanded bytes before extraction. Decode and check types, orientation, dimensions and readability. Record invalid files and duplicate decisions without overwriting the original corpus.
3. Manifest fields include source ID, source tile, acquisition/date, coarse location or group, original label, reviewed class or unknown, reason, split, size, source and image hash, rights, and dataset version. Keep exact sensitive location metadata private if present. Use one source store with manifest references to avoid copies.
4. Group by parent tile or scene, location, acquisition, event and video. Chronological or geographically nearby groups and duplicate/near-duplicate clusters cannot span partitions. Use exact SHA-256 and visual similarity audits before freezing. Use a recorded seed (proposed 80201) only to assign whole eligible groups, with deterministic ordering and class balance. If original groups remain missing, any EuroSAT internal split is exploratory and model selection must use an independently grouped validation collection before the untouched independent final test. Record how it was separated from the final collection.
5. Separate train, validation and final manifests. Publish counts by class, group and exclusion as aggregate non-sensitive evidence. Save read-only records and checksum the manifests. Keep the existing smoke-test imagery and final test untouched during threshold tuning.

Use ignored `data/raw/<source>/<version>/` for approved originals, `data/processed/<pilot-version>/` for derived assets/manifests and `data/local/checkpoints/` for later artifacts. Keep reports with individual manifest paths and imagery private. Tracked files may hold aggregate methodology and measured results.

## Fixed baseline and targets

Proposed mapping v1 uses the existing pinned SqueezeNet labels and only its top-1 output. Water maps `n09332890` (lakeside) and `n09428293` (seashore) as weak proxies. Agriculture maps `n11879895` (rapeseed) as a weak proxy. Built-up maps `n03877845` (palace) as a weak proxy. No forest/vegetation class has a direct scene equivalent in the selected mapping. Every other synset maps to abstention. Freeze this mapping and preprocessor before the final test under operator review. Do not tune it using the published feasibility failures. Report weak proxy taxonomy and coverage, and compare with a simple majority baseline so any uplift over a weak mapping is interpretable.

Use the same source bytes and target taxonomy for each model, with documented model-specific preprocessing. Count abstentions as misses on eligible images. Include them in each all-input confusion matrix and class recall denominator. Report accuracy, macro-F1, precision, recall, class support, accepted-only results, coverage, unsupported false acceptance, errors and grouped uncertainty where meaningful. Report all exclusions. Proposed gates remain **macro-F1 ≥ 0.75**, **≥ 0.10 absolute improvement over SqueezeNet**, and **recall ≥ 0.60 per class**. Scores measure model output, and these are targets rather than achieved results.

## Resource plans

Measured in this phase: **27.61 GB free** on C:, i5-13420H, 15.64 GiB RAM, RTX 3050 Laptop GPU with 6 GiB VRAM and driver 610.91, Windows 11/CPython 3.14.0. GPU training and a compatible training environment are unverified. Preserve the 20 GB free-space buffer and recheck immediately before any install or acquisition.

| Provisional peak component (decimal GB) | Minimal, current laptop | Expanded, after optimization |
| --- | ---: | ---: |
| Compressed acquisition cap | 0.20 | 0.75 |
| Extracted data | 0.35 | 1.50 |
| Prepared artifacts and manifests | 0.10 | 0.40 |
| Training environment and package cache | 3.00 | 5.00 |
| Model weights | 0.05 | 0.25 |
| Checkpoints and exports | 0.30 | 1.50 |
| Scratch | 0.35 | 1.50 |
| Evaluation artifacts | 0.05 | 0.10 |
| **Peak reserved** | **4.40** | **11.00** |
| **Remaining at today's disk space** | **23.21** | **16.61** |

Minimal estimates assume a small frozen encoder and linear head, provisional 6–10 GiB system RAM and CPU-first, with 0 VRAM required for CPU. Expanded estimates assume an approved lightweight partial fine-tune at small batch sizes, provisional 10–14 GiB RAM and 3–5 GiB VRAM if compatible. Benchmark a small approved workload before estimating wall time or committing GPU capacity. Expanded requires at least **31 GB free** before starting, plus practical margin. These are ceilings and planning estimates rather than measured usage. No packages or datasets were acquired.

Additional capabilities and their technique, data, compute and validation dependencies stay in [the recognition matrix](AI_RECOGNITION_REQUIREMENTS.md). Fallback access, license verification and any training or model installation require separate review.

## Phase 8E.2B preparation procedure

Use the existing project Python with Pillow. Acquire only the approved [official RGB archive](https://zenodo.org/api/records/7711810/files/EuroSAT_RGB.zip/content) and store it under ignored `data/raw/eurosat/v2/`. The archive is the source of record and members stay inside it. No extracted image tree is needed. The script checks the publisher MD5, checks ZIP metadata and member CRCs, rejects unsafe paths, validates decoded RGB JPEGs, retains the original labels, and writes a reproducible manifest and a summary to the selected output directory.

```powershell
.\.venv\Scripts\python.exe scripts/prepare_eurosat.py data/raw/eurosat/v2/EuroSAT_RGB.zip data/processed/eurosat-rgb-v2
```

Use the pinned archive and a dedicated ignored output directory. Seed 80201 orders candidate membership via SHA-256. The exploratory split rejects exact duplicates and screens selected images using a 64-bit difference hash at Hamming distance ≤2. This detects some near copies. It cannot establish scene-level geographic independence or exclude all visual near duplicates. Each manifest row records its source member and SHA-256; retain the summary's archive identity with it.

### Independent aerial collection gate

The [USGS NAIP index](https://index.nationalmap.gov/arcgis/rest/services/USGSNAIPImageryIndex/MapServer/0) publishes tile metadata. The [USGS delivery guide](https://www.usgs.gov/the-national-map-data-delivery/gis-data-download) describes individual NAIP downloads and recommends EarthExplorer for bulk access. The approved plan did not identify a fixed list of eligible tiles/crops, their item-level rights, or a verified total byte count. The required multi-group independent collection could therefore not be verified before acquisition. No NAIP media was downloaded and no ground-truth labels were assigned. The publicly documented thumbnail is a single example and cannot fulfill the independent sample plan.

Use the [NAIP review template](NAIP_REVIEW_TEMPLATE.md) after confirming item identifiers, dated acquisitions, resolutions, geographic groups, item-specific rights and fetch/crop caps. Keep the completed CSV under ignored `data/processed/`. Plan 30 independently reviewed samples per class across at least three groups per class, and 30 ambiguous or unsupported samples. Reserve a separate geographically grouped validation collection before opening the final test. Populate reviewer columns with two independent manual labels and a resolved label before counting any ground truth. Keep all NAIP rows outside the EuroSAT development manifests.

### Acquired and processed on 3 December 2026

Acquired the original Helber, Bischke, Dengel and Borth EuroSAT RGB **v2** ZIP from the official Zenodo endpoint above. The publisher lists MIT and references the Copernicus Sentinel data terms. Retain the dataset creator credit, license notice and applicable Copernicus attribution for any later distribution. Verified **94,658,721 bytes**, publisher MD5 `f46e308c4d50d4bf32fedad2d3d62f3b`, and local SHA-256 `b4f5b234ecb7d7ff9c6cddb046543b4717c53fd6e9815be6c0e80cc614f51b90`. The expanded ZIP members total **91,844,360 bytes**. Extraction wrote **zero** image bytes to disk. Archive members are decoded one at a time with a 64 kB member cap.

| Original label | Count | Treatment |
| --- | ---: | --- |
| AnnualCrop | 3,000 | Agriculture candidate |
| PermanentCrop | 2,500 | Agriculture candidate |
| Forest | 3,000 | Forest or vegetation candidate |
| River | 2,500 | Water candidate |
| SeaLake | 3,000 | Water candidate |
| Industrial | 2,500 | Built-up candidate |
| Residential | 3,000 | Built-up candidate |
| HerbaceousVegetation | 3,000 | Excluded as ambiguous |
| Highway | 2,500 | Excluded as ambiguous |
| Pasture | 2,000 | Excluded as ambiguous |

All 27,000 JPEGs were valid. No exact byte duplicates were found. Seven inspected candidates were excluded by the difference-hash screen, and 19,093 eligible rows remained outside the sample quota. The remaining 7,500 exclusions are the three unmapped labels. The **300 train / 100 exploratory validation / 0 independent test** partitions each contain **75 train and 25 validation per class**, with no test membership. These labels come from the original corpus and mapping. Individual dominance has not been manually adjudicated. No geographic grouping metadata was available in this archive, so the split cannot support independent aerial or UAV claims.

Local output is `data/processed/eurosat-rgb-v2/manifest.csv` and `summary.json`. Manifest SHA-256 is `a9108af7e9c881068c4b7bb0bb881da8ad1271d2b444d4599619d9a65922cc39`. The archive and all output records are excluded from Git. Independent collection size and labels are currently zero. Phase 8E.2B remains open.

The archive and 4,614,697 bytes of generated manifests occupied **99,273,418 bytes** in total. The identical rerun recreated only these manifests and wrote no separate extraction or disk scratch files. C: held 65.81 GB free before acquisition and was still above the 20 GB buffer after preparation. Drive-wide free-space differences exceeded this phase's measured footprint, so they are not attributed to the dataset. No dependencies were added. The existing environment is Windows 11, CPython 3.14.0, Intel Core i5-13420H, 15.64 GiB RAM and RTX 3050 Laptop GPU with 6 GiB VRAM, NVIDIA driver 610.91. GPU training remains unverified.

### Future Phase 8E.3 proposal

Start by comparing the pinned SqueezeNet baseline and majority baseline with a four-class linear probe over frozen features from TorchGeo `ResNet18_Weights.SENTINEL2_RGB_MOCO` (publisher lists CC BY 4.0). Consider TorchVision `MobileNet_V3_Small_Weights.IMAGENET1K_V1` (9.8 MB per publisher) as a lightweight generic comparison. Neither encoder provides the four approved decision labels by itself. A fitted probe, new dependency or weight requires separate approval. Confirm test-source overlap, ranges and license notices first. Use an isolated CPU PyTorch/TorchVision environment only if approved, with TorchGeo or a reviewed checkpoint adapter. Reserve the existing minimal 4.40 GB peak budget, including up to 50 MB of weights at one time, and recheck disk before proceeding. PyTorch lists Windows Python 3.14 support, while the specific wheel and GPU training path remain untested here. [TorchGeo model documentation](https://docs.torchgeo.org/en/v0.8.0/api/models.html) · [TorchVision model documentation](https://docs.pytorch.org/vision/stable/models/generated/torchvision.models.mobilenet_v3_small.html) · [PyTorch platform requirements](https://pytorch.org/get-started/locally/)
