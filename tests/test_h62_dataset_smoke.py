import csv
import hashlib

import pytest

from scripts.h62_dataset_smoke import compare_boxes, select_media


def manifest(tmp_path, collection='demonstration', relative='01_DEMONSTRATION_MEDIA/example.webm', digest=None):
    media = tmp_path / relative
    media.parent.mkdir(parents=True, exist_ok=True)
    media.write_bytes(b'fixture')
    row = dict(media_id='demo', collection=collection, media_type='video', relative_path=relative,
               license_name='CC0', license_url='https://example.com/license', source_page_url='https://example.com/source',
               file_size_bytes=7, sha256=digest or hashlib.sha256(b'fixture').hexdigest())
    folder = tmp_path / '04_MANIFESTS'
    folder.mkdir(exist_ok=True)
    with (folder / 'MASTER_MANIFEST.csv').open('w', newline='', encoding='utf-8') as handle:
        writer = csv.DictWriter(handle, fieldnames=row)
        writer.writeheader()
        writer.writerow(row)
    return media


def test_demo_manifest_and_hash(tmp_path):
    media = manifest(tmp_path)
    assert select_media(tmp_path, ['demo'])[0][1] == media
    media.write_bytes(b'changed')
    with pytest.raises(ValueError, match='SHA-256'):
        select_media(tmp_path, ['demo'])


def test_evaluation_and_path_rejection(tmp_path):
    manifest(tmp_path, collection='evaluation', relative='02_INDEPENDENT_EVALUATION_MEDIA/example.webm')
    with pytest.raises(ValueError, match='Only demonstration'):
        select_media(tmp_path, ['demo'])
    manifest(tmp_path, relative='01_DEMONSTRATION_MEDIA/../outside.webm')
    with pytest.raises(ValueError, match='Only demonstration'):
        select_media(tmp_path, ['demo'])
    with pytest.raises(ValueError, match='distinct'):
        select_media(tmp_path, ['demo', 'demo'])


def test_model_comparison_disregards_track_ids():
    old = {'label': 'person', 'confidence': .35, 'xyxy': [1, 2, 3, 4], 'track_id': 7}
    replay = {**old, 'track_id': 1}
    assert compare_boxes([old], [replay])
    assert not compare_boxes([old], [{**replay, 'confidence': .5}])
    assert not compare_boxes([old], [{**replay, 'xyxy': [1, 2, 3, 5]}])
