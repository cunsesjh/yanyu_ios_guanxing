import tempfile
import unittest
from pathlib import Path

from yyjh.ios_backup import extract_dat_dbs


class IOSBackupTests(unittest.TestCase):
    def test_backup_root_validation_happens_before_crypto(self):
        with tempfile.TemporaryDirectory() as temp:
            with self.assertRaisesRegex(ValueError, 'Manifest'):
                extract_dat_dbs(temp, 'password')

    def test_backup_password_must_not_be_empty(self):
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp)
            (path / 'Manifest.plist').write_bytes(b'')
            (path / 'Manifest.db').write_bytes(b'')
            with self.assertRaisesRegex(ValueError, '备份密码'):
                extract_dat_dbs(temp, '')


if __name__ == '__main__':
    unittest.main()
