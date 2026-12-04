import tempfile
import unittest
from pathlib import Path
import base64
import hashlib
import json
import plistlib
import struct
from types import SimpleNamespace
from unittest.mock import patch

from Crypto.Cipher import AES

from yyjh.ios_backup import (
    _account_cores_from_backup,
    _account_values,
    _expand_keyed_archive,
    extract_and_decode,
    extract_and_decode_candidates,
    extract_dat_dbs,
)
from yyjh.ios_keychain import (
    SERVICE,
    _apple_gcm_open,
    device_value_from_keychain,
    derive_outer_key,
)
from yyjh.game import savefmt
from yyjh.config import keytables
from yyjh.localdb import sqlitedb


def _der(tag, payload):
    size = len(payload)
    if size < 128:
        length = bytes([size])
    else:
        raw = size.to_bytes((size.bit_length() + 7) // 8, 'big')
        length = bytes([0x80 | len(raw)]) + raw
    return bytes([tag]) + length + payload


def _der_pair(key, value, value_tag=0x0c):
    return _der(0x30, _der(0x0c, key.encode('ascii')) + _der(value_tag, value))


def _keychain_der(service, key, value, value_tag=0x0c, metadata=()):
    pairs = [_der_pair('svce', service.encode('utf-8'))]
    pairs.extend(_der_pair(name, item) for name, item in metadata)
    pairs.append(_der_pair(key, value, value_tag))
    return _der(0x31, b''.join(pairs))


def _seal_empty_nonce_gcm(key, plaintext):
    aes = AES.new(key, AES.MODE_ECB)
    ciphertext = bytearray()
    for offset in range(0, len(plaintext), 16):
        stream = aes.encrypt((1 + offset // 16).to_bytes(16, 'big'))
        ciphertext.extend(a ^ b for a, b in zip(plaintext[offset:offset + 16], stream))
    h_value = int.from_bytes(aes.encrypt(bytes(16)), 'big')
    state = 0
    for offset in range(0, len(ciphertext), 16):
        block = bytes(ciphertext[offset:offset + 16]).ljust(16, b'\0')
        state = _gf_mul_test(state ^ int.from_bytes(block, 'big'), h_value)
    length_block = (len(ciphertext) * 8).to_bytes(8, 'big')
    state = _gf_mul_test(state ^ int.from_bytes(bytes(8) + length_block, 'big'), h_value)
    tag = (int.from_bytes(aes.encrypt(bytes(16)), 'big') ^ state).to_bytes(16, 'big')
    return bytes(ciphertext) + tag


def _gf_mul_test(left, right):
    result = 0
    for _ in range(128):
        if right & (1 << 127):
            result ^= left
        left = (left >> 1) ^ (0xE1000000000000000000000000000000 if left & 1 else 0)
        right = (right << 1) & ((1 << 128) - 1)
    return result


class IOSBackupTests(unittest.TestCase):
    def test_account_parser_reads_only_myuseserver_ids(self):
        values = [{'id': 'account-id-1'}, {'id': 'account-id-2'},
                  {'uid': 'not-an-account'}, {'id': ''}]
        encoded = base64.b64encode(json.dumps(values).encode()).decode()
        preference = f'<string name="myuseserver">{encoded}</string>'.encode()

        class Cursor:
            def execute(self, *_args):
                self.args = _args
                return [('prefs', 'AppDomain-com.lanjing.yanyu.appstore',
                         'Library/Preferences/com.lanjing.yanyu.appstore.plist',
                         b'plist metadata')]

            def __enter__(self): return self
            def __exit__(self, *_args): return False

        class Backup:
            def manifest_db_cursor(self):
                self.cursor = Cursor()
                return self.cursor
            def _decrypt_inner_file(self, **_kwargs): return preference

        backup = Backup()
        self.assertEqual(_account_cores_from_backup(backup), ['account-id-1', 'account-id-2'])
        self.assertEqual(backup.cursor.args[1], (
            'Library/Preferences/com.lanjing.yanyu.appstore.plist',
            'AppDomain-com.lanjing.yanyu.appstore'))

    def test_account_parser_reads_myuseserver_from_binary_plist(self):
        account_list = [{'id': '0123456789abcdef'}]
        preference = plistlib.dumps({
            'myuseserver': base64.b64encode(json.dumps(account_list).encode()).decode()
        }, fmt=plistlib.FMT_BINARY)

        class Cursor:
            def execute(self, *_args):
                return [('prefs', 'AppDomain-com.lanjing.yanyu.appstore',
                         'Library/Preferences/com.lanjing.yanyu.appstore.plist',
                         b'plist metadata')]
            def __enter__(self): return self
            def __exit__(self, *_args): return False

        class Backup:
            def manifest_db_cursor(self): return Cursor()
            def _decrypt_inner_file(self, **_kwargs): return preference

        self.assertEqual(_account_cores_from_backup(Backup()), ['0123456789abcdef'])

    def test_account_parser_ignores_other_preference_and_json_files(self):
        class Cursor:
            def execute(self, *_args):
                self.args = _args
                return []
            def __enter__(self): return self
            def __exit__(self, *_args): return False

        class Backup:
            def manifest_db_cursor(self):
                self.cursor = Cursor()
                return self.cursor
            def _decrypt_inner_file(self, **_kwargs):
                raise AssertionError('non-target files must not be decrypted')

        backup = Backup()
        self.assertEqual(_account_cores_from_backup(backup), [])
        self.assertEqual(backup.cursor.args[1], (
            'Library/Preferences/com.lanjing.yanyu.appstore.plist',
            'AppDomain-com.lanjing.yanyu.appstore'))

    def test_keyed_archive_uid_references_are_expanded(self):
        archived = {
            '$archiver': 'NSKeyedArchiver',
            '$version': 100000,
            '$objects': [
                '$null',
                {'$class': plistlib.UID(5), 'NS.keys': plistlib.UID(2),
                 'NS.objects': plistlib.UID(3)},
                ['myuseserver'],
                [[{'id': 'archive-account-1'}, {'accountId': 'archive-account-2'}]],
                'unused',
                {'$classname': 'NSDictionary', '$classes': ['NSDictionary', 'NSObject']},
            ],
            '$top': {'root': plistlib.UID(1)},
        }
        expanded = _expand_keyed_archive(archived)
        self.assertEqual(_account_values(expanded),
                         ['archive-account-1', 'archive-account-2'])

    def test_plist_data_and_nested_base64_account_list(self):
        accounts = [{'id': 'binary-account-1'}, {'userId': 'binary-account-2'}]
        encoded = base64.b64encode(json.dumps(accounts).encode())
        raw_plist = plistlib.dumps({'myuseserver': encoded}, fmt=plistlib.FMT_BINARY)
        expanded = _expand_keyed_archive(plistlib.loads(raw_plist))
        self.assertEqual(_account_values(expanded),
                         ['binary-account-1', 'binary-account-2'])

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

    def test_keychain_uuid_decrypts_v_data_and_checks_gcm_tag(self):
        class_key = b'c' * 32
        item_key = b'i' * 16
        device_uuid = '01234567-89ab-cdef-0123-456789abcdef'
        der = _keychain_der(SERVICE, 'data', device_uuid.encode('ascii'))
        wrapped = AES.new(class_key, AES.MODE_KW).seal(item_key)
        encrypted = _seal_empty_nonce_gcm(item_key, der)
        value = struct.pack('<III', 3, 1, len(wrapped)) + wrapped + encrypted
        keychain = {'genp': [{'svce': SERVICE, 'v_Data': value}]}

        self.assertEqual(device_value_from_keychain(keychain, {1: class_key}), device_uuid)
        damaged = value[:-1] + bytes([value[-1] ^ 1])
        self.assertIsNone(_apple_gcm_open(item_key, damaged[12 + len(wrapped):]))

    def test_unrelated_keychain_item_with_other_class_key_is_skipped(self):
        target_class_key = b'c' * 32
        other_class_key = b'x' * 32
        item_key = b'i' * 16
        device_uuid = '01234567-89ab-cdef-0123-456789abcdef'
        der = _keychain_der(SERVICE, 'data', device_uuid.encode('ascii'))

        def record(class_key, protection_class, service, plaintext):
            wrapped = AES.new(class_key, AES.MODE_KW).seal(item_key)
            encrypted = _seal_empty_nonce_gcm(item_key, plaintext)
            data = struct.pack('<III', 3, protection_class, len(wrapped)) + wrapped + encrypted
            return {'svce': service, 'v_Data': data}

        keychain = {'genp': [
            record(other_class_key, 2, 'unrelated.service', b'unrelated'),
            record(target_class_key, 1, SERVICE, der),
        ]}
        self.assertEqual(device_value_from_keychain(keychain, {1: target_class_key}), device_uuid)

    def test_device_uuid_can_be_nested_in_exact_service_keychain_plist_value(self):
        class_key = b'c' * 32
        item_key = b'i' * 16
        device_uuid = 'fedcba98-7654-3210-fedc-ba9876543210'
        nested_plist = plistlib.dumps(
            {'$objects': ['$null', device_uuid], '$top': {'root': plistlib.UID(1)}},
            fmt=plistlib.FMT_BINARY)
        der = _keychain_der(SERVICE, 'wrapped-value', nested_plist, value_tag=0x04)
        wrapped = AES.new(class_key, AES.MODE_KW).seal(item_key)
        encrypted = _seal_empty_nonce_gcm(item_key, der)
        value = struct.pack('<III', 3, 1, len(wrapped)) + wrapped + encrypted
        keychain = {'genp': [{'svce': SERVICE, 'v_Data': value}]}

        self.assertEqual(device_value_from_keychain(keychain, {1: class_key}), device_uuid)

    def test_keychain_item_uuid_metadata_is_not_used_as_device_uuid(self):
        class_key = b'c' * 32
        item_key = b'i' * 16
        item_uuid = '11111111-2222-3333-4444-555555555555'
        device_uuid = 'fedcba98-7654-3210-fedc-ba9876543210'
        der = _keychain_der(SERVICE, 'data', device_uuid.encode('ascii'),
                            metadata=(('UUID', item_uuid.encode('ascii')),))
        wrapped = AES.new(class_key, AES.MODE_KW).seal(item_key)
        encrypted = _seal_empty_nonce_gcm(item_key, der)
        value = struct.pack('<III', 3, 1, len(wrapped)) + wrapped + encrypted
        keychain = {'genp': [{'svce': SERVICE, 'v_Data': value}]}

        self.assertEqual(device_value_from_keychain(keychain, {1: class_key}), device_uuid)

    def test_unrelated_service_uuid_is_never_used(self):
        class_key = b'c' * 32
        item_key = b'i' * 16
        uuid = '01234567-89ab-cdef-0123-456789abcdef'
        der = _keychain_der('another.app.service', 'data', uuid.encode('ascii'))
        wrapped = AES.new(class_key, AES.MODE_KW).seal(item_key)
        encrypted = _seal_empty_nonce_gcm(item_key, der)
        value = struct.pack('<III', 3, 1, len(wrapped)) + wrapped + encrypted
        # The outer plist claims the desired service, but the authenticated
        # DER record does not; only the decrypted service must be trusted.
        keychain = {'genp': [{'svce': SERVICE, 'v_Data': value}]}

        self.assertIsNone(device_value_from_keychain(keychain, {1: class_key}))

    def test_outer_key_derivation_matches_extraction_tool_formula(self):
        account = '12345678901'
        device = '01234567-89ab-cdef-0123-456789abcdef'

        def easy(text):
            return bytes((byte + 10) & 0xff for byte in text.encode('utf-8')[::-1])

        half_device = hashlib.md5(
            b'kjie00o0' + easy('b' * (64 - len(device)) + device + 'collect')
        ).hexdigest()[-8:]
        half_account = hashlib.md5(
            b'js9qf8me' + easy(account[::-1] + 'kjie00o0')
        ).hexdigest()[-8:]
        self.assertEqual(derive_outer_key(account, device), half_device + half_account)

    def test_ios_backup_inner_key_fallback_is_version_agnostic(self):
        # The extraction tool tries its iOS platform pool for local backup
        # rows even when a version-specific key table entry is absent.
        account = 'fallback-account-73672'
        outer_key = 'o' * 16
        for version in (73648, 73672):
            candidates = keytables.candidate_inner_keys('ios', '%08d' % version)
            self.assertTrue(set(keytables.IOS_BACKUP_INNER_KEY_CANDIDATES).issubset(candidates))
            self.assertNotIn('po06ewkx', candidates)
            data = {'DBVersion': version, 'EncryptID': account,
                    'MainRole': {'Name': '备份角色'}, 'Roles': {}, 'Rnds': {}}
            for inner_key in keytables.IOS_BACKUP_INNER_KEY_CANDIDATES:
                content = savefmt.build_new(data, '%08d' % version, inner_key, outer_key)
                decoded, meta = savefmt.unwrap_new(content, outer_key, 'ios')
                self.assertEqual(decoded, data)
                self.assertEqual(meta['inner_key'], inner_key)

    def test_encrypted_backup_flow_derives_key_and_decodes_database(self):
        account = 'test-account-12345'
        device_uuid = '01234567-89ab-cdef-0123-456789abcdef'
        class_key = b'c' * 32
        item_key = b'i' * 16
        der = _keychain_der(SERVICE, 'data', device_uuid.encode('ascii'))
        wrapped = AES.new(class_key, AES.MODE_KW).seal(item_key)
        v_data = struct.pack('<III', 3, 1, len(wrapped)) + wrapped + _seal_empty_nonce_gcm(item_key, der)
        keychain = plistlib.dumps({'genp': [{'svce': SERVICE, 'v_Data': v_data}]}, fmt=plistlib.FMT_BINARY)
        prefs_value = base64.b64encode(json.dumps([{'id': 'other-account'}, {'id': account}]).encode()).decode()
        prefs = f'<string name="myuseserver">{prefs_value}</string>'.encode()

        expected = {'DBVersion': 73672, 'ServerID': 25, 'EncryptID': account,
                    'MainRole': {'Name': '备份角色'}, 'Roles': {}, 'Rnds': {}}
        outer_key = derive_outer_key(account, device_uuid)
        fallback_inner_key = keytables.IOS_BACKUP_INNER_KEY_CANDIDATES[0]
        content = savefmt.build_new(expected, '00073672', fallback_inner_key, outer_key)
        save_id = hashlib.md5(account.encode()).hexdigest()

        class Cursor:
            def execute(self, query, parameters=()):
                if 'keychain' in query:
                    self.rows = [('keychain', b'keychain metadata')]
                else:
                    self.rows = [('prefs', 'AppDomain-com.lanjing.yanyu.appstore', b'prefs metadata')]
                return self

            def __iter__(self):
                return iter(self.rows)

        class FakeBackup:
            def __init__(self, **_kwargs):
                self.keybag = SimpleNamespace(classes_keys={1: class_key})

            def test_decryption(self):
                return True

            def manifest_db_cursor(self):
                class Context:
                    def __enter__(self): return Cursor()
                    def __exit__(self, *_args): return False
                return Context()

            def _decrypt_inner_file(self, file_id, file_bplist):
                return {'keychain': keychain, 'prefs': prefs, 'db': db_path.read_bytes()}[file_id]

            def _get_manifest_rows_generator(self, **_kwargs):
                yield 'db', 'AppDomain-com.lanjing.yanyu.appstore', 'Documents/1/server25/dat.db', None

            def _file_metadata_from_manifest(self, *_args):
                return 'db', b'db metadata'

            def _cleanup(self):
                pass

        class BackupError(Exception):
            pass

        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp) / 'backup'
            root.mkdir()
            (root / 'Manifest.plist').write_bytes(b'present')
            (root / 'Manifest.db').write_bytes(b'present')
            db_path = Path(temp) / 'source.db'
            sqlitedb.write_save(str(db_path), save_id, content, '{}')
            with patch('yyjh.ios_backup._library', return_value=(
                    FakeBackup, BackupError, BackupError, BackupError)):
                result = extract_and_decode(root, 'backup-password')

        self.assertEqual(result.data, expected)
        self.assertEqual(result.kind, 'ios-backup')
        self.assertEqual(result.version, '00073672')
        self.assertEqual(result.inner_key, fallback_inner_key)


if __name__ == '__main__':
    unittest.main()
