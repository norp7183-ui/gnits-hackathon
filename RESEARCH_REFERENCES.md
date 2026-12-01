# AURORA research evidence register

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

## Entry template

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
