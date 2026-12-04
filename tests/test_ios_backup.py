import tempfile
from pathlib import Path

import pytest

from yyjh.ios_backup import extract_dat_dbs


def test_backup_root_validation_happens_before_crypto():
    with tempfile.TemporaryDirectory() as temp:
        with pytest.raises(ValueError, match='Manifest'):
            extract_dat_dbs(temp, 'password')


def test_backup_password_must_not_be_empty():
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp)
        (path / 'Manifest.plist').write_bytes(b'')
        (path / 'Manifest.db').write_bytes(b'')
        with pytest.raises(ValueError, match='备份密码'):
            extract_dat_dbs(temp, '')
