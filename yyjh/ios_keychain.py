"""Read the Yanyu device UUID from an encrypted iPhone backup keychain.

The backup keybag and file encryption are handled by iphone-backup-decrypt.
This module only implements Apple's keychain ``v_Data`` envelope and the
game's documented device/account outer-key derivation.
"""
from __future__ import annotations

import hashlib
import hmac
import re
import struct

from iphone_backup_decrypt import utils


SERVICE = 'com.lanjing.niubility.uuid'
_UUID_RE = re.compile(
    rb'(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}')


def _text(value):
    if isinstance(value, bytes):
        return value.decode('utf-8', 'ignore')
    return str(value or '')


def _apple_gcm_open(key, blob):
    if not isinstance(blob, (bytes, bytearray)) or len(blob) < 17:
        return None
    try:
        from Crypto.Cipher import AES
        # Older backup keychain records use an all-zero nonce.  Newer iOS
        # records prepend the standard 12-byte GCM nonce to the ciphertext.
        nonces = [(None, bytes(blob))]
        if len(blob) >= 29:
            nonces.insert(0, (bytes(blob[:12]), bytes(blob[12:])))
        for nonce, encrypted in nonces:
            plain = _apple_gcm_open_once(key, encrypted, nonce)
            if plain is not None:
                return plain
        return None
    except Exception:
        return None


def _apple_gcm_open_once(key, blob, nonce):
    try:
        from Crypto.Cipher import AES
        aes = AES.new(bytes(key), AES.MODE_ECB)
        ciphertext, tag = bytes(blob[:-16]), bytes(blob[-16:])
        h_value = int.from_bytes(aes.encrypt(bytes(16)), 'big')
        state = 0
        for offset in range(0, len(ciphertext), 16):
            block = ciphertext[offset:offset + 16].ljust(16, b'\0')
            state = _gf_mul(state ^ int.from_bytes(block, 'big'), h_value)
        length_block = (len(ciphertext) * 8).to_bytes(8, 'big')
        state = _gf_mul(state ^ int.from_bytes(b'\0' * 8 + length_block, 'big'), h_value)
        j0 = nonce + b'\0\0\0\1' if nonce is not None else bytes(16)
        expected_tag = (int.from_bytes(aes.encrypt(j0), 'big') ^ state).to_bytes(16, 'big')
        if not hmac.compare_digest(expected_tag, tag):
            return None
        plain = bytearray()
        for offset in range(0, len(ciphertext), 16):
            if nonce is not None:
                counter = nonce + (2 + offset // 16).to_bytes(4, 'big')
            else:
                counter = (1 + offset // 16).to_bytes(16, 'big')
            stream = aes.encrypt(counter)
            plain.extend(a ^ b for a, b in zip(ciphertext[offset:offset + 16], stream))
        return bytes(plain)
    except Exception:
        return None


def _gf_mul(left, right):
    result = 0
    for _ in range(128):
        if right & (1 << 127):
            result ^= left
        left = (left >> 1) ^ (0xE1000000000000000000000000000000
                              if left & 1 else 0)
        right = (right << 1) & ((1 << 128) - 1)
    return result


def _der_length(data, offset):
    if offset >= len(data):
        raise ValueError('truncated DER length')
    first = data[offset]
    offset += 1
    if first < 0x80:
        return first, offset
    count = first & 0x7f
    if count == 0 or count > 4 or offset + count > len(data):
        raise ValueError('invalid DER length')
    return int.from_bytes(data[offset:offset + count], 'big'), offset + count


def _der_tlv(data, offset):
    if offset >= len(data):
        raise ValueError('truncated DER item')
    tag = data[offset]
    length, start = _der_length(data, offset + 1)
    end = min(len(data), start + length)
    return tag, start, end, end


def _der_keychain_item(data):
    """Decode the key/value sequence used for Apple keychain item metadata."""
    result = {}
    try:
        tag, pos, end, _ = _der_tlv(data, 0)
        if tag != 0x31:
            return result
        while pos < end:
            tag, seq_pos, seq_end, next_pos = _der_tlv(data, pos)
            if tag != 0x30:
                break
            key_tag, key_pos, key_end, value_pos = _der_tlv(data, seq_pos)
            if key_tag not in (0x0c, 0x16):
                pos = next_pos
                continue
            key = data[key_pos:key_end].decode('utf-8', 'replace')
            value = None
            if value_pos < seq_end:
                value_tag, value_start, value_end, _ = _der_tlv(data, value_pos)
                raw = data[value_start:value_end]
                if value_tag in (0x0c, 0x16, 0x13):
                    value = raw.decode('utf-8', 'replace')
                elif value_tag == 0x02:
                    value = int.from_bytes(raw, 'big')
                elif value_tag == 0x01:
                    value = bool(raw and raw[0])
                else:
                    value = 'hex:' + raw.hex()
            result[key] = value
            pos = next_pos
    except (IndexError, ValueError):
        return {}
    return result


def _unwrap_item(item, class_keys):
    value = item.get('v_Data') if isinstance(item, dict) else None
    if not isinstance(value, (bytes, bytearray)) or len(value) < 28:
        return None
    value = bytes(value)
    version, protection_class, wrapped_len = struct.unpack('<III', value[:12])
    if version != 3 or wrapped_len > len(value) - 12:
        return None
    class_key = class_keys.get(protection_class)
    if not class_key:
        return None
    try:
        file_key = utils.aes_unwrap(
            key_encryption_key=class_key,
            wrapped_key=value[12:12 + wrapped_len])
    except (ValueError, KeyError, TypeError):
        # A keychain plist contains records for many apps and protection
        # classes. A non-matching class key fails RFC3394 integrity; that is
        # expected while scanning, not a reason to abort the backup import.
        return None
    if not file_key:
        return None
    plain = _apple_gcm_open(file_key, value[12 + wrapped_len:])
    return _der_keychain_item(plain) if plain else None


def _items(keychain):
    if not isinstance(keychain, dict):
        return
    for section in ('genp', 'inet', 'cert', 'keys'):
        rows = keychain.get(section) or []
        if isinstance(rows, list):
            yield from rows


def device_value_from_keychain(keychain, class_keys, service=SERVICE):
    """Return the UUID stored under the game's keychain service."""
    items = list(_items(keychain))
    # Prefer the known service, but do not require it: iOS and extraction
    # tools have changed the service/agrp names across releases.
    items.sort(key=lambda item: 0 if _text(item.get('svce') or item.get('service')) == service else 1)
    for item in items:
        item_service = _text(item.get('svce') or item.get('service'))
        if service and item_service == service:
            pass
        elif service and item_service and 'yanyu' not in item_service.lower() and 'lanjing' not in item_service.lower():
            # Still inspect records without a service name; skip unrelated
            # records that clearly belong to another application.
            if not item.get('v_Data'):
                continue
        if not isinstance(item, dict):
            continue
        record = _unwrap_item(item, class_keys)
        if record:
            for value in record.values():
                device_value = _device_uuid_from_value(value)
                if device_value:
                    return device_value
    return None


def _device_uuid_from_value(value):
    """Find a UUID in one decrypted keychain value, including nested plist data."""
    import plistlib
    if isinstance(value, str) and value.startswith('hex:'):
        try:
            value = bytes.fromhex(value[4:])
        except ValueError:
            return None
    if isinstance(value, (bytes, bytearray)):
        raw = bytes(value)
        if raw.startswith(b'bplist00'):
            try:
                parsed = plistlib.loads(raw)
            except (ValueError, plistlib.InvalidFileException):
                return None
            objects = parsed.get('$objects', []) if isinstance(parsed, dict) else []
            for item in objects:
                for text in _nested_text_values(item):
                    match = _UUID_RE.search(text.encode('utf-8'))
                    if match:
                        return match.group(0).decode('ascii')
        match = _UUID_RE.search(raw)
        return match.group(0).decode('ascii') if match else None
    match = _UUID_RE.search(_text(value).encode('utf-8'))
    return match.group(0).decode('ascii') if match else None


def _nested_text_values(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, (bytes, bytearray)):
        yield bytes(value).decode('utf-8', 'ignore')
    elif isinstance(value, dict):
        for child in value.values():
            yield from _nested_text_values(child)
    elif isinstance(value, (list, tuple)):
        for child in value:
            yield from _nested_text_values(child)


def device_value_from_backup(backup, service=SERVICE):
    """Read and decrypt keychain records using an unlocked backup."""
    import plistlib
    with backup.manifest_db_cursor() as cursor:
        rows = list(cursor.execute(
            "SELECT fileID, domain, relativePath, file FROM Files "
            "WHERE (relativePath LIKE '%keychain%' OR domain LIKE '%keychain%') "
            "AND flags=1"))
    for row in rows:
        if len(row) == 4:
            file_id, domain, relative_path, file_blob = row
        else:  # compatibility with older backup wrapper test doubles
            file_id, file_blob = row[0], row[-1]
            domain, relative_path = '', ''
        raw = backup._decrypt_inner_file(file_id=file_id, file_bplist=file_blob)
        if not raw:
            continue
        try:
            keychain = plistlib.loads(raw) if raw.startswith(b'bplist00') else None
        except (ValueError, plistlib.InvalidFileException):
            keychain = None
        if isinstance(keychain, dict):
            value = device_value_from_keychain(keychain, backup.keybag.classes_keys, service=service)
            if value:
                return value
        # Never search the whole keychain blob for an arbitrary UUID: it may
        # belong to another app/item and would derive a plausible but wrong key.
    return None


def derive_outer_key(account_core, device_value):
    """Match the game's 16-character iOS/Android outer-key derivation."""
    device_value = str(device_value).strip()
    account_core = str(account_core).strip()
    payload = ('b' * max(0, 64 - len(device_value)) + device_value + 'collect')
    half_device = hashlib.md5(
        b'kjie00o0' + bytes((ord(ch) + 10) & 0xff for ch in payload[::-1])
    ).hexdigest()[-8:]
    account_payload = account_core[::-1] + 'kjie00o0'
    half_account = hashlib.md5(
        b'js9qf8me' + bytes((ord(ch) + 10) & 0xff
                            for ch in account_payload[::-1])
    ).hexdigest()[-8:]
    return half_device + half_account
