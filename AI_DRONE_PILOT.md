# Phase 8E.2B bounded drone pilot

The returned Reviewer C CSV matched all 16 neutral item IDs in the fixed package and the owner mapping. Valid responses per reviewer were 16. A–B agreement was 43.75% (Cohen’s κ 0.298), A–C was 56.25% (0.437), and B–C was 43.75% (0.291). Five items were unanimous and descriptive Fleiss’ κ was 0.336. C's fuller instructions limit comparisons across reviewers. The unchanged CSV and item-level adjudication report remain private. No majority decision has been accepted as ground truth.

The [continuation and review package](#continuation-and-review-package) extends the initial results below. Both independent reviews have been received. Phase 8E.2B remains open for [human adjudication and partition acceptance](#independent-review-quality-gate).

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

## Independent review quality gate

Both UTF-8 CSV submissions contained one valid record per original, for 16 matched items. The second filename had an XLS suffix, but the bytes contained CSV text. All 16 original media sizes and SHA-256 hashes matched the manifest. Original review hashes and per-item comparisons are retained locally.

### Third independent review

The operator approved a third independent scene review before adjudication. The offline Reviewer C ZIP is under the ignored `data/processed/drone-pilot-review/` directory. It uses neutral visible identifiers, all 16 unchanged originals and separately accessible credits. The owner reports that Reviewer C returned `reviewer-C-completed.csv`. The validated private copy is preserved with the comparison. Human adjudication remains pending.

Reviewer C received **AURORA drone scene guide C v1.0**, adapted from the [labeling guide](AI_DRONE_LABEL_GUIDE.md). The packaged `CLASSIFICATION-GUIDE.html` has SHA-256 `9c3e1bdb3100680f6f4491a0e9d52d2797ed5ce83443ec0c80aba38c03ea0d30`. It adds examples, video guidance and explicit confidence definitions. It requires notes for mixed, uncertain, unable-to-view and low-confidence responses. The initial two reviewers used shorter instructions. The three assessments therefore differ in instructional conditions. Preserve the original 43.75% agreement and κ 0.298 as the two-reviewer baseline. After the third CSV arrives, decide whether the initial reviewers should independently repeat their review under the same clarified guide. A majority is supporting evidence for human adjudication. No final labels or partitions are accepted.

The ZIP contains 20 entries and all 16 originals match the manifest hashes. Headless Edge tested the extracted page with HTTP(S) blocked, using same-volume hard links to avoid duplicating media for testing. All 13 images rendered, all three videos played and sought, and blank defaults, required notes, draft restoration and CSV download with all 16 stable IDs passed. The test used synthetic entries and did not produce human labels.

### Reviewer C package repair

Use `AURORA_Reviewer_C_Package_FIXED.zip` in the ignored reviewer directory. Keep the original ZIP intact. Opening just the legacy HTML reproduced missing pictures. All 13 stills loaded after full extraction. The HTML needs its sibling `media` folder, and the old page gave no useful error when that folder was absent. The fixed page and `START-HERE.txt` explain the Windows **Extract All** workflow and identify missing or undecodable media by item number. All media, the C v1.0 guide and the attribution page are byte-identical. Classification options and their order are unchanged.

Fixed-package drafts and CSV exports use the stable visible IDs `item-01` through `item-16`. The original exported identifiers were descriptive filenames. Keep `reviewer-C-owner-id-map.csv` private beside the ZIP and join the returned CSV's `item_id` to its `reviewer_c_item_id` when aligning original records. Use `original_item_id` in an owner-only comparison copy. Preserve the returned CSV unchanged. The fixed package can still restore an original v1.0 draft. It does not contain the owner mapping or synthetic responses. Rebuild from the pinned original with `python -m scripts.repair_reviewer_c_package`.

Chrome and Microsoft Edge 158 both passed the repair checks from a full ZIP extraction in an unrelated Windows temporary path containing spaces. HTTP and HTTPS were blocked. Each browser decoded all 13 JPEGs, played all three WebMs and sought within each clip. Both restored synthetic legacy and current drafts, exported a 16-row CSV with neutral IDs, and displayed extraction guidance for missing or invalid media. No production review responses were used.

Reviewer C's submission remains necessary for the planned pilot adjudication and independent dataset qualification. Approved development milestones can proceed in parallel under their own qualification and approval requirements.

### Initial two-reviewer baseline

| Measure | Result |
| --- | --- |
| Exact initial agreement | 7/16 (43.75%), with nine disagreements |
| Stills | 6/13 agreements (46.15%) |
| Clips | 1/3 agreement (33.33%) |
| Unweighted Cohen's kappa | 0.298 across the response categories, including mixed and uncertain |

Five stills had agreement on a dominant category, two forest/vegetation, two built-up and one agriculture. There was no water agreement, and the clip agreement was mixed. The grouped, small convenience sample and low counts per class limit inference. Agreement measures consistency of initial human labels. It is not ground truth or AI recognition performance.

Disagreements clustered around agriculture and vegetation, water and adjacent land cover, built-up evidence in mixed scenes, and whether a mixed or uncertain label best describes the evidence. The initial forms all asked for a clearly dominant scene and allowed mixed and uncertain responses. They gave short definitions but few examples for competing features, cultivation cues or scene changes over a clip. The [adjudication guide](AI_DRONE_LABEL_GUIDE.md) clarifies these cases without adding a numerical cutoff or changing the class taxonomy.

Open the private `data/processed/drone-pilot-review/adjudication.html` from the checkout. It shows both independent responses, disputed originals first, and no prefilled human decisions. Play or seek through original clips where supported. Explicitly select the outcome and compatible label and confidence. Explain disputes and exclusions, and record an exclusion reason where applicable. Further-review requests remain pending. Save and restore a private JSON draft as needed. Export a CSV only to the private review folder or another private location, and retain the initial submissions separately. The comparison, notes, detailed statistics, media and exports remain Git-excluded.

The local workflow passed strict CSV validation, intentional missing/invalid/duplicate input checks, media hash checks and Node tests for blank defaults, reason enforcement, statuses, filtering, draft round-trip and 16-row CSV export. No production code or dependencies changed. No additional media were acquired. There are zero adjudicated items or accepted partitions. After the owner returns adjudication, recalculate usable class and capture-group counts by split. Prioritize any water gaps still present after review and new unrelated clips with timestamp-level labels. Retain the five provisional training stills (including the mixed companion), four development stills, four independent stills and three independent clips as provisional. Phase 8E.3 requires sufficient reviewed coverage and separate approval.

## Readiness and next gate

The next data step is manual review plus a bounded follow-up of public sources in distinct groups, starting with additional water, forest and built-up locations, and clips from unrelated sites. Build separate training and development pools and hold back independent drone stills and videos before model selection. No physical drone, paid source or larger archive is required by this plan. Phase 8E.3 still requires explicit approval and a sufficient reviewed data split. The [frontend handoff](AI_DRONE_ROADMAP.md#backend-contracts-and-frontend-handoff) remains applicable.

## Continuation and review package

Before acquisition the cumulative allowance was 115 stills and 233,510,298 still bytes, four clips and 73,131,090 video bytes, 306,641,388 total media bytes and 960,941,829 additional persistent bytes. The downloader checked the existing directory and applied known per-original download bounds. The [follow-up source inventory](scripts/drone_pilot_followup_sources.json) records original creator links, artifact URLs, license, capture group, exact bytes and SHA-256. Eight stills added 30,262,830 bytes and one clip added 69,784,920 bytes. The original seven files and their manifests remain intact.

| Added source group | Proposal and license |
| --- | --- |
| Northumberland woodland and Vosges forest | Forest/vegetation. CC BY-SA 4.0 and CC0 1.0 respectively. |
| Lake Willoughby and Lac de Joux | Water. Both CC BY-SA 4.0. |
| Batad terraces and Pomar harvested fields | Agriculture. Both CC BY 4.0. |
| Pendren village and De Beauvoir Square, London | Built-up. Both CC BY-SA 4.0. |
| Kakerdi lake and Kakerdaja bog | Mixed clip. CC0 1.0. |

Cumulative originals total 13 stills (65,187,988 bytes) and three videos (147,648,774 bytes), for 212,836,762 media bytes across 15 conservative capture groups. The remaining video allowance is 3,346,170 bytes. The stills have three proposals per category and one mixed scene. The videos have one agriculture proposal and two mixed items. No human reviews have been supplied.

The combined manifest SHA-256 is `b81216e354abc3a6408a1c5a1e953eb3f2c274bde91139f3d56f8f4a7702ed80`. It reproduced byte for byte in reversed inventory order. The existing preparation utility checked all 16 hashes and decoded every original, and found zero exact duplicates or sampled near-duplicate candidates. The provisional assignments passed group and duplicate checks. One attempted allocation put the mixed Chapultepec companion outside its Mexico City group. The validator rejected it, and both records now share the provisional training role. The mixed companion remains outside the four-class counts. The two source inventories can reproduce the combined manifest by applying `previous_candidate_roles` as `candidate_partition` to the original entries and appending the follow-up `sources`. Leave the actual `partition` values exploratory until the owner accepts the reviewed split.

| Role | Provisional candidates | Accepted |
| --- | ---: | ---: |
| Training | 5 stills in 4 groups. Four class proposals and one mixed companion kept with its Mexico City group. | 0 |
| Development | 4 stills in 4 groups, one proposal per class. | 0 |
| Independent image | 4 stills in 4 groups, one proposal per class. | 0 |
| Independent video | 3 clips in 3 groups. Scene-level review only. | 0 |

In `data/processed/drone-pilot-review/`, the owner opens `reviewer-A.html` and the teammate opens `reviewer-B.html`. Use a normal browser with the files in their existing folder structure. If working on another computer, give the teammate the reviewer B page and the originals with the same relative paths, or use the public-original links with internet access. Respect the listed attribution and license. Each reviewer chooses a scene and confidence, gives a reason for mixed, uncertain or unviewable items, and exports their CSV before closing. The blank reviewer CSVs are an alternate worksheet. Return files privately to the owner, or place both independently completed files in the ignored review folder with distinct names. The owner compares them only after both have submitted. Use `adjudication-blank.csv` to record agreement or disagreement, the resolved label and the rationale. Keep unresolved cases marked mixed or uncertain and retain both original reviewer files.

Provisional roles are grouping reservations. Keep the proposed independent files out of model development and tuning. At best there is one candidate per class in each still split. After review, the smallest useful still expansion toward two groups per class per split is one additional unrelated group for each class in each split (12 stills if the current proposals all hold). Even that is a feasibility collection. Independent video needs timestamp-level labels and more unrelated clips for class coverage. Qualify brief originals under the remaining video cap or request a separately bounded cap change with exact sources and sizes. No physical drone or paid imagery is required.

### Video compatibility plan

Rapsfeld remains at 68,224,867 bytes and the new Estonia original is 69,784,920 bytes. Both exceed the current 24 MiB upload limit. The local PyAV 17.1.0 runtime exposes the libvpx-vp9 encoder. For a later approved application fixture, use one WebM VP9 derivative at 960×540, without audio, with presentation times carried through and a target bitrate of 2 Mbit/s. For Rapsfeld that is about 10.1 MB of encoded video before overhead. Allocate at most 24 MiB for the derivative and validate the final size, duration, decode, frame count and source-to-output PTS alignment before use. Record source and derivative hashes, encoder/version/settings, actual dimensions and timeline mapping. Preserve the original and creator credit and mark changes. Reduced detail and added compression limit use for small visible features. Use the derivative for application compatibility, with the original retained for evaluation. No new derivative was generated and none of the three clips has timestamp-level ground truth. [FFmpeg codec documentation](https://ffmpeg.org/ffmpeg-codecs.html)

Estonia decoded as 1920×1080 WebM VP9, duration 52.586 seconds, with 1,576 frames. Actual sampled PTS were 0, 10.01, 20.02 and 30.03 seconds. The last frame was at 52.553 seconds.

### Storage investigation

Entry free space was 41,493,667,840 bytes. Inspected project-owned directories without deletion. The project venv is 410,654,586 bytes, matching the earlier 410.65 MB inventory. The Phase 8C tree is 86,122,750 bytes, matching 86.12 MB. The Phase 8A tree is 130,686,901 bytes against the earlier 125.73 MB, a roughly 4.96 MB difference. Logs are about 0.12 MB and the pytest cache about 0.015 MB. The new review package occupies 74,075 bytes, for cumulative persistent pilot storage of 212,921,820 bytes including the original manifest and worksheet. These totals cannot explain the prior multi-gigabyte drive-wide changes. The cause remains unresolved. The 20 GB reserve remains available.

## Three-reviewer adjudication

Open the private `data/processed/drone-pilot-review/three-reviewer-adjudication.html` on the owner checkout. It covers the 11 disputed originals and shows all three independent labels, confidence values and notes with the applicable guide. Its draft and CSV exports start without owner decisions. Record a rationale for a resolved label, uncertainty or exclusion. Keep all exports in private storage. The five unanimous samples still require qualification checks before accepting dataset partitions. Phase 8E.2B remains open.
