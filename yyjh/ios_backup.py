"""Extract the Yanyu save database from an encrypted iPhone backup.

The backup is decrypted locally.  Only the encrypted Manifest index and the
matching Yanyu ``dat.db`` files are touched; the rest of a large device backup
is never copied or walked.
"""
from __future__ import annotations

import os
import base64
import hashlib
import json
import plistlib
import re
import tempfile
from pathlib import Path


YANYU_DOMAIN = "AppDomain-com.lanjing.yanyu.appstore"
YANYU_PATH = "Documents/%/server%/dat.db"
YANYU_PREFS_PATH = "Library/Preferences/Cocos2dxPrefsFile.xml"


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
    """Extract and decode the first complete save (compatibility helper)."""
    candidates = extract_and_decode_candidates(backup_dir, password, runtime, progress)
    if not candidates:
        raise ValueError('已找到烟雨江湖 dat.db，但没有可解析的存档。')
    return candidates[0]['result']


def extract_and_decode_candidates(backup_dir, password, runtime='ios', progress=lambda text: None,
                                 diagnostic=lambda text: None):
    """Decode every account/save found in an encrypted iPhone backup."""
    from .localdb.decrypt import decode_db
    from .localdb import sqlitedb
    from .ios_keychain import derive_outer_key, device_value_from_backup

    # Keep one unlocked backup open so the keychain and dat.db use the same
    # decrypted Manifest index and keybag. This avoids re-running PBKDF2.
    root = _validate_root(backup_dir)
    EncryptedBackup, not_encrypted, bad_password, not_backup = _library()
    backup = None
    try:
        progress('正在校验备份密码、解密备份索引…')
        backup = EncryptedBackup(backup_directory=str(root), passphrase=password)
        backup.test_decryption()
        progress('正在从备份钥匙串提取装置值和账号标识…')
        device_value = device_value_from_backup(backup)
        if not device_value:
            raise ValueError('备份钥匙串中没有找到烟雨江湖装置值。')
        account_cores = _account_cores_from_backup(backup, diagnostic=diagnostic)
        if not account_cores:
            raise ValueError('备份中没有找到烟雨江湖账号标识，无法派生外层密钥。')
        progress('装置值提取成功，正在解码烟雨江湖存档…')
        rows = list(backup._get_manifest_rows_generator(
            relative_paths_like=YANYU_PATH, domain_like=YANYU_DOMAIN, flags=1))
        if not rows:
            raise FileNotFoundError('备份中没有找到烟雨江湖 dat.db。')
        failures = []
        candidates = []
        matched_rows = 0
        with tempfile.TemporaryDirectory(prefix='guanxing-ios-backup-') as temp:
            for index, (file_id, domain, relative_path, _meta) in enumerate(rows, 1):
                raw = backup._decrypt_inner_file(
                    file_id=file_id,
                    file_bplist=backup._file_metadata_from_manifest(
                        relative_path, domain)[1])
                path = os.path.join(temp, f'dat-{index}.db')
                with open(path, 'wb') as stream:
                    stream.write(raw)
                try:
                    save_rows = sqlitedb.read_all(path)
                except Exception as exc:
                    failures.append(str(exc))
                    continue
                for row_index, save_row in enumerate(save_rows, 1):
                    save_id = str(save_row.get('id') or '').lower()
                    for account_core in account_cores:
                        if hashlib.md5(account_core.encode('utf-8')).hexdigest() != save_id:
                            continue
                        matched_rows += 1
                        diagnostic(f'账号与存档索引匹配：文件序号={index}；行序号={row_index}')
                        row_path = os.path.join(temp, f'dat-{index}-row-{row_index}.db')
                        sqlitedb.write_save(row_path, save_row['id'],
                                            save_row['content'], save_row['player'])
                        try:
                            outer_key = derive_outer_key(account_core, device_value)
                            progress(f'正在解析第 {index}/{len(rows)} 个存档…')
                            result = decode_db(row_path, runtime=runtime,
                                               outer_key=outer_key, account=account_core)
                            result.source = f'{backup_dir}::{domain}/{relative_path}'
                            result.kind = 'ios-backup'
                            data = result.data if isinstance(result.data, dict) else {}
                            candidates.append({
                                'result': result,
                                'account': account_core,
                                'server': str(result.server or data.get('ServerID', '')),
                                'version': result.version or data.get('DBVersion', ''),
                                'role': str((data.get('MainRole') or {}).get('Name', '')
                                            or data.get('Name', '') or '未命名角色'),
                                'path': f'{domain}/{relative_path}',
                            })
                        except Exception as exc:
                            failures.append(str(exc))
        diagnostic(f'账号/存档处理完成：候选账号数={len(account_cores)}；'
                   f'索引匹配行数={matched_rows}；成功解码存档数={len(candidates)}')
        if candidates:
            return candidates
        if matched_rows == 0:
            raise ValueError('备份中提取到的账号候选与 dat.db 存档索引不匹配；无法确认账号标识。')
        raise ValueError('已找到烟雨江湖 dat.db，但无法解码：' +
                         (failures[-1] if failures else '没有可解析的 dat.db'))
    finally:
        if backup is not None:
            backup._cleanup()


def _account_cores_from_backup(backup, diagnostic=lambda text: None):
    """Read all account cores from the game's backed-up preferences."""
    found = []
    with backup.manifest_db_cursor() as cursor:
        rows = list(cursor.execute(
            "SELECT fileID, domain, relativePath, file FROM Files "
            "WHERE (relativePath LIKE ? OR relativePath LIKE ? "
            "OR relativePath LIKE ? OR relativePath LIKE ? "
            "OR relativePath LIKE ?) AND domain LIKE ? AND flags=1",
            ('%Preferences%', '%prefs%', '%.xml', '%.plist', '%.json',
             '%lanjing.yanyu%')))
    for row in rows:
        if len(row) == 4:
            file_id, _domain, relative_path, file_blob = row
        else:
            file_id, _domain, file_blob = row
            relative_path = ''
        if relative_path.lower().endswith('dat.db'):
            continue
        diagnostic(f'偏好候选文件：{relative_path or "(未知路径)"}')
        raw = backup._decrypt_inner_file(file_id=file_id, file_bplist=file_blob)
        if not raw:
            continue
        payloads = []
        # Cocos preferences normally store a base64 JSON list, but the key
        # and wrapper changed between iOS releases. Inspect only preference
        # files belonging to the game and accept XML/plist/JSON variants.
        for match in re.finditer(rb'>([A-Za-z0-9+/=_-]{12,})<', raw):
            token = match.group(1)
            for decoder in (base64.b64decode, base64.urlsafe_b64decode):
                try:
                    padded = token + b'=' * (-len(token) % 4)
                    decoded = (decoder(padded, validate=False)
                               if decoder is base64.b64decode else decoder(padded))
                    if decoded.startswith((b'{', b'[')):
                        payloads.append(json.loads(decoded.decode('utf-8')))
                        break
                except (ValueError, TypeError, UnicodeError, json.JSONDecodeError):
                    pass
        # Cocos2dxPrefsFile.xml is not always a standards-compliant plist.
        # Capture direct named string values as well as embedded JSON blobs.
        for match in re.finditer(
                rb'<(?:string|integer)\s+name=["\']([^"\']+)["\'][^>]*>'
                rb'([^<]{8,})</(?:string|integer)>', raw, re.I):
            try:
                key = match.group(1).decode('utf-8', 'ignore')
                value = match.group(2).decode('utf-8', 'ignore').strip()
            except UnicodeError:
                continue
            if value:
                payloads.append({key: value})
        try:
            payloads.append(json.loads(raw.decode('utf-8')))
        except (ValueError, TypeError, UnicodeError, json.JSONDecodeError):
            pass
        try:
            parsed = plistlib.loads(raw)
            payloads.append(_expand_keyed_archive(parsed))
        except (ValueError, plistlib.InvalidFileException, TypeError):
            pass
        for payload in payloads:
            for value in _account_values(payload):
                if value not in found:
                    found.append(value)
        diagnostic(f'偏好文件解析完成：{relative_path or "(未知路径)"}；解析出候选数={len(found)}')
    diagnostic(f'账号标识扫描结束：偏好候选文件数={len(rows)}；候选账号数={len(found)}')
    return found


def _account_values(payload):
    """Find possible account cores anywhere in the game's preference payloads.

    Key names vary by game version, so collect plausible scalar IDs from the
    app's own preference files. A candidate is accepted only later if its MD5
    exactly matches a save-row ID; unrelated strings cannot select a save.
    """
    account_keys = {
        'id', 'account', 'accountid', 'userid', 'uid', 'encryptid',
        'usercore', 'accountcore',
    }
    container_keys = {'myuseserver', 'servers', 'accountlist', 'userlist'}
    values = []
    stack = [payload]
    while stack:
        current = stack.pop(0)
        if isinstance(current, (str, int)):
            candidate = str(current).strip()
            if (8 <= len(candidate) <= 128
                    and re.fullmatch(r'[A-Za-z0-9._:@+-]+', candidate)
                    and candidate not in values):
                values.append(candidate)
            continue
        if isinstance(current, dict):
            for key, value in current.items():
                normalized = re.sub(r'[^a-z0-9]', '', str(key).lower())
                if normalized in account_keys and isinstance(value, (str, int, bytes)):
                    candidate = _scalar_text(value)
                    if len(candidate) >= 8 and candidate not in values:
                        values.append(candidate)
                elif normalized in container_keys and isinstance(value, (str, bytes)):
                    nested = _decode_embedded_payload(value)
                    if nested is not None:
                        stack.append(nested)
                elif isinstance(value, (dict, list)):
                    stack.append(value)
                elif isinstance(value, bytes):
                    nested = _decode_embedded_payload(value)
                    if nested is not None:
                        stack.append(nested)
                elif isinstance(value, (str, int)):
                    stack.append(value)
        elif isinstance(current, list):
            stack.extend(current)
        elif isinstance(current, bytes):
            nested = _decode_embedded_payload(current)
            if nested is not None:
                stack.append(nested)
    return values


def _scalar_text(value):
    if isinstance(value, bytes):
        return value.decode('utf-8', 'ignore').strip()
    return str(value).strip()


def _decode_embedded_payload(value):
    """Decode JSON stored as UTF-8, NSData, or Base64 in preferences."""
    raw = value.encode('utf-8') if isinstance(value, str) else bytes(value)
    candidates = [raw]
    try:
        decoded = base64.b64decode(raw, validate=True)
        if decoded != raw:
            candidates.append(decoded)
    except (ValueError, TypeError):
        pass
    for candidate in candidates:
        candidate = candidate.strip().lstrip(b'\xef\xbb\xbf')
        if candidate.startswith((b'{', b'[')):
            try:
                return json.loads(candidate.decode('utf-8'))
            except (ValueError, UnicodeError, json.JSONDecodeError):
                continue
    return None


def _expand_keyed_archive(payload):
    """Resolve NSKeyedArchiver UID references in an Apple preference plist."""
    if not isinstance(payload, dict) or not isinstance(payload.get('$objects'), list):
        return payload
    objects = payload['$objects']
    active = set()

    def resolve(value):
        if isinstance(value, plistlib.UID):
            index = value.data
            if index >= len(objects) or index in active:
                return None
            active.add(index)
            try:
                return resolve(objects[index])
            finally:
                active.remove(index)
        if isinstance(value, list):
            return [resolve(item) for item in value]
        if isinstance(value, dict):
            # Foundation NSDictionary stores keys and values in parallel UID
            # arrays; NSArray stores only NS.objects.
            keys_ref, values_ref = value.get('NS.keys'), value.get('NS.objects')
            if keys_ref is not None and values_ref is not None:
                keys, values = resolve(keys_ref), resolve(values_ref)
                if isinstance(keys, list) and isinstance(values, list):
                    return {str(key): item for key, item in zip(keys, values)}
            if 'NS.string' in value:
                return resolve(value['NS.string'])
            if 'NS.objects' in value:
                return resolve(value['NS.objects'])
            return {key: resolve(item) for key, item in value.items()
                    if key != '$class'}
        return value

    top = payload.get('$top') or {}
    root = top.get('root')
    return resolve(root) if root is not None else payload


def _account_core_from_backup(backup):
    """Backward-compatible single-account helper."""
    values = _account_cores_from_backup(backup)
    return values[0] if values else None
