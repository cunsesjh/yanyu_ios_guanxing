"""Extract the Yanyu save database from an encrypted iPhone backup.

The backup is decrypted locally.  Only the encrypted Manifest index and the
matching Yanyu ``dat.db`` files are touched; the rest of a large device backup
is never copied or walked.
"""
from __future__ import annotations

import os
import tempfile
from pathlib import Path


YANYU_DOMAIN = "AppDomain-com.lanjing.yanyu.appstore"
YANYU_PATH = "Documents/%/server%/dat.db"


class BackupDependencyError(RuntimeError):
    """Raised when the optional backup crypto dependency is unavailable."""


def _library():
    try:
        from iphone_backup_decrypt import EncryptedBackup
        from iphone_backup_decrypt.exceptions import (
            BackupNotEncryptedError, IncorrectPassphraseError,
            NotABackupFolderError,
        )
    except ImportError as exc:  # pragma: no cover - exercised by packaging
        raise BackupDependencyError(
            '当前桌面版缺少 iPhone 备份解密组件，请重新安装完整版本。') from exc
    return EncryptedBackup, BackupNotEncryptedError, IncorrectPassphraseError, NotABackupFolderError


def _validate_root(backup_dir):
    root = Path(backup_dir).expanduser().resolve()
    if not root.is_dir():
        raise ValueError('所选路径不是 iPhone 备份目录。')
    if not (root / 'Manifest.plist').is_file() or not (root / 'Manifest.db').is_file():
        raise ValueError('备份目录缺少 Manifest.plist 或 Manifest.db，请选择最外层备份目录。')
    return root


def extract_dat_dbs(backup_dir, password, progress=lambda text: None):
    """Return ``[(relative_path, bytes), ...]`` for Yanyu ``dat.db`` files."""
    if not isinstance(password, str) or not password:
        raise ValueError('请输入创建这份加密备份时设置的备份密码。')
    root = _validate_root(backup_dir)
    EncryptedBackup, not_encrypted, bad_password, not_backup = _library()
    progress('正在校验备份密码、解密备份索引…')
    backup = None
    try:
        backup = EncryptedBackup(backup_directory=str(root), passphrase=password)
        # This decrypts only Manifest.db. It is the expensive PBKDF2 step, but
        # does not read the 70 GB payload files.
        backup.test_decryption()
        progress('索引解密成功，正在查找烟雨江湖 dat.db…')
        rows = list(backup._get_manifest_rows_generator(
            relative_paths_like=YANYU_PATH, domain_like=YANYU_DOMAIN, flags=1))
        if not rows:
            raise FileNotFoundError(
                '备份中没有找到烟雨江湖 dat.db；请确认游戏已安装并包含在本机备份中。')
        out = []
        for index, row in enumerate(rows, 1):
            _file_id, domain, relative_path, _meta = row
            progress(f'正在解密烟雨江湖存档 ({index}/{len(rows)})…')
            out.append((f'{domain}/{relative_path}', backup.extract_file_as_bytes(
                relative_path, domain_like=domain)))
        progress(f'已提取 {len(out)} 个烟雨江湖 dat.db。')
        return out
    except bad_password:
        raise ValueError('备份密码不正确，或该备份不是用此密码创建的。') from None
    except not_encrypted:
        raise ValueError('这不是加密本机备份；请重新创建并勾选“加密本地备份”。') from None
    except not_backup:
        raise ValueError('备份目录格式不受支持，请选择 Finder/iTunes 的标准备份目录。') from None
    finally:
        if backup is not None:
            backup._cleanup()


def extract_and_decode(backup_dir, password, runtime='ios', progress=lambda text: None):
    """Extract candidate databases and decode the first complete save."""
    from .localdb.decrypt import decode_db

    candidates = extract_dat_dbs(backup_dir, password, progress)
    failures = []
    with tempfile.TemporaryDirectory(prefix='guanxing-ios-backup-') as temp:
        for index, (name, raw) in enumerate(candidates, 1):
            path = os.path.join(temp, f'dat-{index}.db')
            with open(path, 'wb') as stream:
                stream.write(raw)
            try:
                progress(f'正在解析第 {index}/{len(candidates)} 个存档…')
                result = decode_db(path, runtime=runtime)
                result.source = f'{backup_dir}::{name}'
                result.kind = 'ios-backup'
                return result
            except Exception as exc:  # keep trying another server/account entry
                failures.append(str(exc))
    detail = failures[-1] if failures else '没有可解析的 dat.db'
    raise ValueError('已找到烟雨江湖 dat.db，但无法解码：' + detail)
