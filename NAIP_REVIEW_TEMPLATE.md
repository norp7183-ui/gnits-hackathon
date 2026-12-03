# NAIP review manifest

Use this header for the private local CSV after source verification. Add one row per crop. Keep proposed labels separate from reviewer decisions and leave the adjudicated label empty until both reviews are complete.

```csv
sample_id,publisher,official_item_url,tile_id,acquisition_date,source_group,gsd_metres,source_crs,crop_bounds,crop_sha256,item_rights,attribution,proposed_label,label_source,reviewer_one_label,reviewer_two_label,adjudicated_label,review_status,partition,exclusion_reason
```
