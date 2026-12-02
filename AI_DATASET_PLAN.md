# Phase 8E.2A overhead RGB dataset plan

This is the selection and preparation plan. Acquisition and preparation execution belong to **8E.2B after separate approval**. No archive was downloaded. The four-class pilot is one part of [AURORA's broader scope](MASTER_REQUIREMENTS.md).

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

Additional capabilities and their technique, data, compute and validation dependencies stay in [the recognition matrix](AI_RECOGNITION_REQUIREMENTS.md). Work stops at 8E.2A. Approval for the exact EuroSAT RGB archive and a bounded independent collection is the next decision. Fallback access, license verification and any training or model installation require separate review.
