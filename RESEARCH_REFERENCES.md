# AURORA research evidence register

The [drone-first dataset and checkpoint matrices](AI_DRONE_ROADMAP.md#dataset-qualification) link to publisher releases, original research and terms for the revised direction. They record research evidence for Level 2 reporting.

This register tracks evidence to obtain for future modules. Each row is an open request, so findings, numerical parameters, and licensing remain unverified until recorded against an original source.

| Evidence to obtain | Intended use | What to check before use |
|---|---|---|
| UAV endurance studies, equipment manuals, battery datasheets, and charging curves | Define plausible fictional endurance, recharge, and downtime behaviors for Phases 7A–7B. | Platform, payload, temperature, test conditions, battery chemistry, and permitted reuse. |
| Published UAV incident reports and manufacturer fault documentation | Identify technical failure modes for scripted scenarios. | Distinguish substantiated causes from contributing factors. Document applicability to different aircraft and omit personal or operational details. |
| GNSS, radio-link, and environmental limitation studies | Specify fictional GPS, communication, and weather interruptions. | Test environment, geography, uncertainty, and whether reuse is permitted. |
| Geospatial data source and tile-provider documentation | Select appropriate basemap, elevation, or disaster layers for later visualization. | Coordinate reference system, attribution, offline terms, coverage, resolution, and redistribution rights. |
| Publicly documented aerial image, video, and disaster datasets | Select representative Phase 8 examples and real held-out evaluation material. | Label provenance, licensing, permitted redistribution, privacy, and geographic or disaster-type bias. |
| Pretrained computer-vision model cards, weights, and original benchmarks | Compare candidate models, validate inference on aerial imagery, and document confidence and annotations. | Weights and code licenses, data overlap, task and metric comparability, and laptop performance. |
| Peer-reviewed UAV disaster management studies and public-agency case studies | Ground the problem statement and compare manual and fictional automated workflows. | Separate observations from proposed methods. Record scope, reproducibility, limitations, and practical relevance to the demo. |

## Verified Phase 8A sources

| Original source | Finding, license and relevance |
| --- | --- |
| [SqueezeNet](https://arxiv.org/abs/1602.07360), Iandola, Han, Moskewicz, Ashraf, Dally and Keutzer (2016) | Compact CNN for ImageNet classification. The paper's sub-megabyte figure concerns a compressed variant and does not describe the downloaded ONNX artifact. ImageNet results do not establish aerial accuracy. |
| [SqueezeNet model specification](https://github.com/onnx/models/tree/main/validated/vision/classification/squeezenet) and [SqueezeNet 1.1 ONNX artifact](https://huggingface.co/onnxmodelzoo/squeezenet1.1-7/blob/main/squeezenet1.1-7.onnx), ONNX Model Zoo | Documents RGB normalization and 1,000 classes. Artifact is listed as Apache-2.0 and the published SHA-256 matched the downloaded model. Use the scores as generic image labels. Review licenses of additional assets separately. |
| [ONNX Runtime CPU installation](https://onnxruntime.ai/docs/get-started/with-python.html) and [license](https://github.com/microsoft/onnxruntime/blob/main/LICENSE), Microsoft | Windows x64 CPU distribution with MIT license. Redistributed copies must retain the applicable license and notices. GPU acceleration and full-service concurrency were outside the run. |
| [YOLO11](https://docs.ultralytics.com/models/yolo11) and [publisher distribution terms](https://github.com/ultralytics/yolo11), Ultralytics (2024) | YOLO11n predicts COCO boxes, with CPU ONNX results reported by the publisher. Its AGPL-3.0 or enterprise terms and aerial domain mismatch make it a comparison candidate. Review source disclosure and network-use terms before adoption. |
| [SegFormer](https://github.com/NVlabs/SegFormer), Xie, Wang, Yu, Anandkumar, Alvarez and Luo (2021), and [NVIDIA B0 ADE checkpoint](https://huggingface.co/nvidia/segformer-b0-finetuned-ade-512-512) | Provides semantic scene masks. The B0 artifact is 15 MB and the reference terms restrict use to noncommercial research or evaluation. ADE20K classes and benchmarks do not validate aerial environmental segmentation. |
| [North portion of Kilauea volcano](https://commons.wikimedia.org/wiki/File:North_portion_of_Kilauea_volcano.jpg), USGS (2018), and [USGS copyright and credit policy](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits) | USGS photograph marked U.S. public domain. Credit USGS. This is one provenance-checked feasibility image; representative held-out datasets and their licenses remain to be evaluated. |

See [the local benchmark](AI_FEASIBILITY.md) for measured timing, memory, scores and artifact hashes.

## Phase 8B environmental samples

- USGS, [North portion of Kilauea volcano](https://commons.wikimedia.org/wiki/File:North_portion_of_Kilauea_volcano.jpg), 2018. U.S. public domain. SHA-256 `2c195a1832f848c49b3ad797d227f4da8142dc41b60a924d26c892148c5f6a67`.
- USGS Alaska Science Center, [Portage Glacier and Carpathian Peak](https://commons.wikimedia.org/wiki/File:Portage_Glacier_USGS.jpg), 2002. U.S. public domain. SHA-256 `5fa53219b98cf799edccc736d48c6cee77b3f8a41269395a276b341ccf331412`.
- Andrea Booher, FEMA, [Mississippi flood aerial photograph](https://commons.wikimedia.org/wiki/File:FEMA_-_2942_-_Photograph_by_Andrea_Booher_taken_on_07-09-1993_in_Missouri.jpg), 1993. U.S. public domain. SHA-256 `09ea0d9f754db3e407797d3e1a60e7ed7df3c06aba3f9c6f8d2aebd02a5596c7`.

Credit the originating agencies and creators. This sample collection supports feasibility checks. The [integrated benchmark](IMAGE_ANALYSIS_API.md#integrated-cpu-measurements) preserves all returned labels.

## Phase 8C video samples

- USGS (2018), [Kīlauea lava lake video](https://commons.wikimedia.org/wiki/File:Kilauea_volcano_eruption-_Watch_incredible_footage_of_lava_lake.webm), U.S. public domain. Tested the published VP9 WebM. SHA-256 `904f0ba16fda7af3762aafb1b170ea1927ac3cfc04e560efa251185baa488fe0`.
- CSU/CIRA and NOAA GOES imagery (2025), [Thunderstorms Move Over Flooded Waters](https://commons.wikimedia.org/wiki/File:Thunderstorms_Move_Over_Flooded_Waters_(CIRA_2025-04-10_-_nolabels_portrait).webm), marked U.S. public domain in the file record. Source WebM SHA-256 `14876518d292f999b30a476cc45e138884e24b848b9926426d8b63224796f0f2`. The local test derivative resampled to 10 fps and 540 × 960 and encoded silent H.264 MP4. Derivative SHA-256 `56e70b506efcede991337a99764a57de7fef475704edebc4c4e48b1306258c10`.

The clips support feasibility checks. The [live benchmark](VIDEO_ANALYSIS_API.md#live-cpu-measurements) preserves all returned ranked labels.

## Phase 8E.1 verified technical research

| Original source | Finding, applicability and limits |
| --- | --- |
| [EuroSAT](https://github.com/phelber/EuroSAT), Patrick Helber, Benjamin Bischke, Andreas Dengel and Damian Borth, IEEE JSTARS (2019), DOI [10.1109/JSTARS.2019.2918242](https://doi.org/10.1109/JSTARS.2019.2918242) | 27,000 georeferenced Sentinel-2 images with 10 land-use categories. Useful for taxonomy and satellite baseline. It does not validate UAV RGB recognition. Repository code license is [MIT](https://github.com/phelber/EuroSAT/blob/master/LICENSE). Confirm terms of the actual dataset distribution before acquisition. |
| [LoveDA](https://zenodo.org/records/5706578), Junjue Wang, Zhuo Zheng, Ailong Ma, Xiaoyan Lu and Yanfei Zhong (2021), DOI [10.5281/zenodo.5706578](https://doi.org/10.5281/zenodo.5706578) | 5,987 high-resolution images for urban/rural land-cover segmentation. Relevant for water masks and source shift. Publisher lists CC BY-NC-SA 4.0, academic-only use and Google Earth terms. Its listed 9.6 GB compressed release exceeds the current practical buffer budget. |
| [Cross-sensor domain adaptation for high spatial resolution urban land-cover mapping](https://doi.org/10.1016/j.rse.2022.113058), Junjue Wang, Ailong Ma, Yanfei Zhong, Zhuo Zheng and Liangpei Zhang (2022) | Evaluates adaptation between airborne and spaceborne imagery. Supports treating sensor domains separately. Evidence is specific to its sensors and land-cover tasks. Publisher abstract verified. No asset license determined. |
| [Sen1Floods11](https://openaccess.thecvf.com/content_CVPRW_2020/html/w11/Bonafilia_Sen1Floods11_A_Georeferenced_Dataset_to_Train_and_Test_Deep_Learning_CVPRW_2020_paper.html), Derrick Bonafilia, Beth Tellman, Tyler Anderson and Erica Issenberg (2020) | Documents georeferenced Sentinel-1 flood segmentation and associated benchmarks. Relevant for event-level assessment and water masking. SAR evidence does not establish optical RGB accuracy. Exact data and weight redistribution terms remain unverified. |
| [SatMAE](https://doi.org/10.52202/068431-0015), Yezhen Cong, Samar Khanna, Chenlin Meng, Patrick Liu, Erik Rozi, Yutong He, Marshall Burke, David Lobell and Stefano Ermon (2022) | Shows transfer from temporal and multispectral satellite pretraining to downstream benchmarks. Supports testing transfer with limited labels. Relevant checkpoints and asset licenses still need evaluation. Published results do not establish laptop runtime or UAV performance. |
| [Searching for MobileNetV3](https://openaccess.thecvf.com/content_ICCV_2019/html/Howard_Searching_for_MobileNetV3_ICCV_2019_paper.html), Andrew Howard et al. (2019) | CPU-oriented compact architecture, a possible lightweight backbone. Mobile CPU benchmarks are publisher results and differ from AURORA's hardware and data. No weight license inferred from the paper. |
| [Class-Balanced Loss Based on Effective Number of Samples](https://openaccess.thecvf.com/content_CVPR_2019/html/Cui_Class-Balanced_Loss_Based_on_Effective_Number_of_Samples_CVPR_2019_paper.html), Yin Cui, Menglin Jia, Tsung-Yi Lin, Yang Song and Serge Belongie (2019) | Evaluates class reweighting for imbalanced datasets. Candidate method if class support is uneven. Verify any benefit against a simple baseline on AURORA validation data. |
| [Can you trust your model's uncertainty?](https://proceedings.neurips.cc/paper/2019/hash/8558cb408c1d76621371888657d2eb1d-Abstract.html), Yaniv Ovadia et al. (2019) | Finds post-hoc calibration can degrade under shift. Supports reporting confidence coverage and false acceptance on held-out sources. Thresholds require task-specific validation. |

The project requirements and evaluation protocol are in [AI_RECOGNITION_REQUIREMENTS.md](AI_RECOGNITION_REQUIREMENTS.md). No dataset or model artifacts were downloaded for this research.

## Phase 8E.2A dataset and scope sources

| Primary source | Finding and bounds |
| --- | --- |
| [EuroSAT RGB v2 publisher record](https://zenodo.org/records/7711810), Helber et al. (2018), [journal paper](https://doi.org/10.1109/JSTARS.2019.2918242) | Exact RGB release, checksum, size and MIT listing verified. Respect [Copernicus terms](https://dataspace.copernicus.eu/terms-and-conditions). Use satellite development data and evaluate aerial imagery separately. |
| [Bag-of-Visual-Words and Spatial Extensions for Land-Use Classification](https://faculty.ucmerced.edu/snewsam/papers/Yang_ACMGIS10_BagOfVisualWords.pdf), Yi Yang and Shawn Newsam (2010), DOI [10.1145/1869790.1869829](https://doi.org/10.1145/1869790.1869829) | Overhead land-use benchmark derived from public-domain USGS imagery. The research use context and source imagery status do not settle release-specific annotation redistribution rights. |
| [Remote Sensing Image Scene Classification](https://gcheng-nwpu.github.io/#Datasets), Gong Cheng, Junwei Han and Xiaoqiang Lu (2017), DOI [10.1109/JPROC.2017.2675998](https://doi.org/10.1109/JPROC.2017.2675998) | NWPU author lists 700 RGB scenes per class and CC BY-NC 4.0. A fallback for noncommercial research, pending exact archive and overlap checks. |
| [AID project](https://captain-whu.github.io/AID/), Gui-Song Xia et al. (2017), DOI [10.1109/TGRS.2017.2685945](https://doi.org/10.1109/TGRS.2017.2685945) | Multisource aerial scene benchmark with varied resolutions. Research protocols were verified on the project page. Artifact licensing and archive sizes remain unresolved. |
| [USGS EROS NAIP](https://www.usgs.gov/centers/eros/science/usgs-eros-archive-aerial-photography-national-agriculture-imagery-program-naip), USDA/USGS (2018 product documentation) | Orthorectified aerial imagery with geographic tile and year metadata. Candidate independent collection, subject to item rights and group design. Growing-season US imagery does not represent all domains. |
| [The GeoJSON Format](https://www.rfc-editor.org/rfc/rfc7946), Howard Butler et al. (2016), DOI [10.17487/RFC7946](https://doi.org/10.17487/RFC7946) | Standards reference for geographic geometry and coordinate interpretation. Keep persisted GeoJSON separate from board display coordinates and document any transformations. |
| [Impact of Cloud on Active Fire Detections](https://wiki.earthdata.nasa.gov/spaces/FIRMS/blog/2024/08/07/382276882/The%2BImpact%2Bof%2BCloud%2Bon%2BActive%2BFire%2BDetections), NASA FIRMS (2024) | Cloud and thick smoke can obscure satellite fire observations. Useful as a caution for experimental verification, without implying RGB performance or validating wildfire severity. |
| [AURORA original design](https://github.com/norp7183-ui/gnits-hackathon/commit/48d1e78) (2026) and [verified application checkpoint](https://github.com/norp7183-ui/gnits-hackathon/commit/dbfba0b4f982594d049905326de0f9e54cd514c2) | Internal primary evidence for original modes, simulations and measured technical feasibility. Use the [master register](MASTER_REQUIREMENTS.md) for scope and [dataset plan](AI_DATASET_PLAN.md) for research decisions. |

## Entry template

Phase 8E.2B.1 used the official [USGS NAIP imagery index](https://index.nationalmap.gov/arcgis/rest/services/USGSNAIPImageryIndex/MapServer/0), [USGS natural-color service](https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer) and [OpenEarthMap source attribution](https://openaccess.thecvf.com/content/WACV2023/supplemental/Xia_OpenEarthMap_A_Benchmark_WACV_2023_supplemental.pdf#page=10). The [qualification report](AI_AERIAL_QUALIFICATION.md) records the exact checks and license limits.

Phase 8E.2B used the publisher's [exact EuroSAT RGB v2 file endpoint](https://zenodo.org/api/records/7711810/files/EuroSAT_RGB.zip/content). The [USGS NAIP imagery index](https://index.nationalmap.gov/arcgis/rest/services/USGSNAIPImageryIndex/MapServer/0) is an official way to identify individual candidate tiles. Item-specific rights, sizes and independent grouping are still acquisition gates. See the [execution plan](AI_DATASET_PLAN.md).

Create one entry per verified source.

- **Title**
- **Author or publishing organization**
- **Publication date and version, if applicable**
- **Original URL or DOI**
- **Relevant findings and supporting page, section, or table**
- **Intended use in AURORA and target milestone**
- **Limitations, assumptions, and applicability**
- **License, attribution, and redistribution conditions**, where applicable
- **Verification date and reviewer**

## Materials to obtain from the operator

- The official college project report template, submission instructions, and any required citation style.
- Team-approved source material or platform manuals for endurance and charging assumptions, plus any published incident reports the team intends to reference.
- Candidate aerial imagery or disaster dataset links, the source licenses, and confirmation that any team-supplied media can be used and shared.
- Candidate pretrained model cards and weight licenses, plus the target laptop specification for reproducible evaluation.

The report can cite vetted entries after the template and source material are supplied.
