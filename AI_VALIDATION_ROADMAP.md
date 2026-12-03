# Phase 8E environmental AI roadmap

Phase 8E.1, 8E.2A and revised 8E.2 planning are complete. The [drone-first roadmap](AI_DRONE_ROADMAP.md) governs upcoming acquisition, independent validation, integration and the frontend handoff. [EuroSAT preparation](AI_DATASET_PLAN.md) is complete and supplementary. The [NAIP qualification](AI_AERIAL_QUALIFICATION.md) preserves the completed metadata investigation as optional aerial evidence.

Phase 8B and 8C established genuine local image and sampled-video inference. SqueezeNet 1.1 is the baseline for comparison. Existing volcano, flood, glacier and storm examples include incorrect labels and do not establish environmental accuracy. The report deadline supplied by the operator is **10 December 2026**. Prioritize a small set of meaningful, validated capabilities within the available time.

## Proposed capabilities

| Recognition objective | Candidate task to evaluate |
| --- | --- |
| Water bodies, forests, vegetation, agriculture, built-up areas and general road or infrastructure scenes | Classify image-level scenes first. Evaluate segmentation only where pixel boundaries and labeled evidence add value. |
| Flooded landscapes, smoke and wildfire | Compare scene classification with feature detection or segmentation where appropriately annotated datasets support it. Evaluate confusion with water, clouds, haze and other common alternatives. |
| Visible environmental change or damage indicators | Evaluate paired-image or spatial methods only when suitable annotations and validation exist. Severity and rescue outcomes require separate evidence. |

These are research objectives. Keep the scope to non-sensitive civilian environmental imagery. Exclude individual identification, tracking, surveillance, targeting and operational UAV guidance.

## Approval-gated milestones

| Milestone | Deliverable and evidence gate |
| --- | --- |
| **8E.1 Recognition requirements and research** | Define and prioritize environmental categories. Compare image classification, feature detection, semantic segmentation, remote sensing and aerial imagery constraints. Select achievable tasks and explicitly defer unsupported ones. |
| **8E.2A Dataset research and selection** | Compare primary sources, task fit, data rights, imagery and storage. Record a bounded selection and independent test plan. |
| **8E.2B Dataset acquisition and preparation** | After separate approval, verify exact artifact rights, size and checksums, then execute the versioned preparation and grouped partitions described in the dataset plan. Keep related frames and near-duplicates together. |
| **8E.3 Pretrained model evaluation** | Record architecture, training dataset, classes, weights, licenses and redistribution, runtime dependencies, CPU/GPU support, memory and compute, limitations and integration cost. Compare specialized pretrained candidates and SqueezeNet on the same independent test protocol. Decide whether pretrained performance is sufficient. |
| **8E.4 Training and fine-tuning, if justified** | Prefer frozen feature extraction, a replacement head or partial fine-tuning over training from scratch. Plan augmentation, imbalance handling and early stopping. Record base weights, dataset version and partitions, class distribution, seeds, configuration, hyperparameters, duration, hardware, peak RAM/VRAM, loss curves, validation results and output artifact identity. Large jobs require an estimate and explicit approval. |
| **8E.5 Evaluation and validation** | Use independent test data and compare against the baseline. Report classification accuracy, precision, recall, F1, per-class results and confusion matrix. Use suitable detection precision/recall or segmentation IoU, mIoU and Dice only when those tasks are implemented. Record failures and evaluate source, lighting, composition and resolution differences. Evaluate possible abstention without describing scores or thresholds as guarantees. |
| **8E.6 AURORA integration** | Preserve the image and video pipelines. Introduce a registry only if multiple validated models justify it. Avoid simultaneous loading without memory measurements. Provide typed capability and result contracts, with model name, version, task, categories, artifact identity, provider and limitations. Preserve archived predictions and their original model metadata across upgrades. Document frontend-ready capabilities and leave the teammate's branch untouched. |
| **8E.7 Complete integration verification** | Exercise live FastAPI image and video requests, readiness, supported model choices and result types, archived results and summaries, invalid or unsupported inputs, limits, model outage, restart and cleanup. Run existing regressions and measure end-to-end latency, inference time, memory and disk. Distinguish validated, experimental, unsupported and planned functionality in the evidence register. |

## Hardware, cost and storage gate

The earlier laptop report identified a Core i5-13420H, about 16 GB RAM, a 6 GB RTX 3050 Laptop GPU, Windows 11 and CPython 3.14. Recheck hardware, actual free disk space, driver, CUDA and framework compatibility before changing the environment. GPU training compatibility remains unverified. Estimate RAM, VRAM, training time, thermal constraints and peak disk use including downloads, extracted data, dependencies, checkpoints and scratch. If a separate compatible Python training environment is needed, preserve the current ONNX inference environment.

Keep expenditure at ₹0. Evaluate local CPU/GPU training first. Before selecting any optional free notebook service, verify current terms, availability, capacity, privacy and billing conditions. Keep the recommended 20 GB free where practical. Require approval before large downloads, large training jobs or destructive cleanup. Keep datasets, weights, checkpoints and private media outside Git and document reproducible setup. See the [permanent resource policy](AI_INSTRUCTIONS.md#permanent-ai-resource-management).

The [bounded drone pilot](AI_DRONE_PILOT.md#continuation-and-review-package) has 16 originals and provisional grouped roles. Keep data readiness open until the two independent reviews, adjudication and class coverage checks are complete. Keep independent drone images and video sealed until final evaluation. Phase 8E.3 requires separate approval. Keep primary sources and measured evidence in [RESEARCH_REFERENCES.md](RESEARCH_REFERENCES.md) for the separate academic report.
