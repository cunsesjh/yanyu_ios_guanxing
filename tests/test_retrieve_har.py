import base64
import json
import tempfile
import unittest
import zlib
from pathlib import Path
from unittest.mock import patch

from yyjh.capture import envelope
from yyjh.capture.retrieve import (CURRENT_GAME_VERSION, decode_response, fetch,
                                   prepare, session_from_har)


def entry(when, path, request_headers, response_headers=None, response_body=None,
          host='yanyuonline.novastargame.net'):
    return {
        'startedDateTime': when,
        'request': {
            'method': 'POST',
            'url': f'https://{host}{path}',
            'headers': [{'name': name, 'value': value}
                        for name, value in request_headers.items()],
        },
        'response': {
            'status': 200,
            'headers': [{'name': name, 'value': value}
                        for name, value in (response_headers or {}).items()],
            'content': {'text': json.dumps(response_body or {'code': 0})},
        },
    }


class RetrieveHarTests(unittest.TestCase):
    def test_code_five_retries_with_current_version_and_persists_headers(self):
        session = {'url': 'https://ios.wlfy.blue8.cn/api_command',
                   'protocol_key': '0123456789abcdef', 'platform': 'ios',
                   'account': 'acc-1', 'session': 'session-1', 'area': '31',
                   'headers': {'ver': '73648', 'appver': '73570',
                               'channel': 'lanjing_ios'}}
        save = {'ServerID': '31', 'EncryptID': 'acc-1',
                'MainRole': {'Name': 'x'}, 'Roles': [], 'Rnds': {}}
        calls = []

        def fake_payload(candidate):
            calls.append(dict(candidate['headers']))
            if len(calls) == 1:
                return {'code': 5, 'msg': '请升级到最新版本'}, 'old-key'
            return {'code': 0, 'data': base64.b64encode(b'cipher').decode()}, 'new-key'

        with patch('yyjh.capture.retrieve._fetch_payload', side_effect=fake_payload), \
             patch('yyjh.capture.retrieve.envelope.open_full',
                   return_value=(save, 73670, 'inner-key')):
            data, version, inner_key = fetch(session)

        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[1]['ver'], CURRENT_GAME_VERSION)
        self.assertEqual(calls[1]['appver'], CURRENT_GAME_VERSION)
        self.assertEqual(session['headers']['ver'], CURRENT_GAME_VERSION)
        self.assertEqual(session['headers']['appver'], CURRENT_GAME_VERSION)
        self.assertEqual(data, save)
        self.assertEqual(version, 73670)
        self.assertEqual(inner_key, 'inner-key')

    def test_code_five_does_not_loop_when_current_version_is_rejected(self):
        session = {'url': 'https://ios.wlfy.blue8.cn/api_command',
                   'protocol_key': '0123456789abcdef', 'platform': 'ios',
                   'account': 'acc-1', 'session': 'session-1', 'area': '31',
                   'headers': {'ver': CURRENT_GAME_VERSION,
                               'appver': CURRENT_GAME_VERSION}}
        with patch('yyjh.capture.retrieve._fetch_payload',
                   return_value=({'code': 5}, 'key')) as request:
            with self.assertRaisesRegex(ValueError, '要求更新客户端版本'):
                fetch(session)
        request.assert_called_once()

    def test_login_during_capture_uses_matching_post_login_session(self):
        old_request = {
            'acc': 'old-account', 'session': 'old-session', 'area': '7',
            'command': 'download', 'plat': 'android', 'sn': 'old-device',
        }
        login_request = {
            'channel': 'test_ios', 'plat': 'ios', 'sn': 'device-sn',
            'sn2': 'device-sn2', 'sn3': 'device-sn3',
            'cookie': 'must-not-be-forwarded',
        }
        post_login_request = {
            'acc': 'new-account', 'session': 'new-session', 'area': '31',
            'command': 'startGame', 'channel': 'test_ios', 'plat': 'ios',
            'sn': 'device-sn', 'sn2': 'device-sn2', 'sn3': 'device-sn3',
        }
        later_request = {
            'acc': 'new-account', 'session': 'new-session', 'area': '31',
            'command': 'uploadPower', 'channel': 'test_ios',
            'appver': '73576', 'cookie': 'must-not-be-forwarded',
        }
        entries = [
            entry('2026-11-12T12:03:10Z', '/api_command', later_request),
            entry('2026-11-12T12:03:03Z', '/api_command', post_login_request,
                  {'k': 'login-k'}),
            entry('2026-11-12T12:03:01Z', '/api_check_user', login_request,
                  {'k': 'login-k'}, {'code': 0, 'data': {'acc': 'new-account'}}),
            entry('2026-11-12T12:03:00Z', '/api_command', old_request,
                  {'k': 'old-k'}),
        ]
        with tempfile.TemporaryDirectory() as folder:
            har_path = Path(folder) / 'capture.har'
            har_path.write_text(json.dumps({'log': {'entries': entries}}), encoding='utf-8')
            with patch('yyjh.capture.retrieve.protocol.derive', side_effect=lambda acc, _k: {
                    'real_key': '0123456789abcdef'}):
                session = session_from_har(har_path)

        self.assertEqual(session['account'], 'new-account')
        self.assertEqual(session['session'], 'new-session')
        self.assertEqual(session['area'], '31')
        self.assertEqual(session['platform'], 'ios')
        _, headers, _ = prepare(session)
        self.assertEqual(headers['sn'], 'device-sn')
        self.assertEqual(headers['sn2'], 'device-sn2')
        self.assertEqual(headers['sn3'], 'device-sn3')
        self.assertEqual(headers['plat'], 'ios')
        self.assertNotIn('cookie', headers)

    def test_pre_host_whalegame_matches(self):
        """v73618+ 先行服新域名 wlfypre.whalegame.cn 也要能匹配登录会话。"""
        request = {
            'acc': 'pre-account', 'session': 'pre-session', 'area': '1',
            'command': 'download3', 'realchannel': 'lanjing_ios_pre',
            'plat': 'ios', 'ver': '73618',
        }
        entries = [
            entry('2026-11-24T04:01:40Z', '/api_command', request,
                  {'k': 'pre-k'}, host='wlfypre.whalegame.cn'),
        ]
        with tempfile.TemporaryDirectory() as folder:
            har_path = Path(folder) / 'capture.har'
            har_path.write_text(json.dumps({'log': {'entries': entries}}),
                                encoding='utf-8')
            with patch('yyjh.capture.retrieve.protocol.derive',
                       side_effect=lambda acc, _k: {
                           'real_key': '0123456789abcdef'}):
                session = session_from_har(har_path)

        self.assertEqual(session['account'], 'pre-account')
        self.assertEqual(session['area'], '1')
        self.assertEqual(session['platform'], 'ios')
        self.assertIn('wlfypre.whalegame.cn', session['url'])

    def test_ios_production_whalegame_host_and_spaced_headers_match(self):
        """v73670 iOS 正式服换域名；ProxyPin 导出的头值可能带空格。"""
        request = {
            'acc': ' ios-account ', 'session': ' 9329965778 ', 'area': ' 20 ',
            'command': ' startGame ', 'channel': ' lanjing_ios ',
            'realchannel': ' lanjing_ios ', 'plat': ' ios ', 'ver': ' 73670 ',
            'appver': ' 73648 ', 'sn': ' device-sn ',
        }
        entries = [entry(
            '2026-12-01T11:02:17Z', '/api_command', request,
            {'k': ' new-host-k '}, host='wlfyios.whalegame.cn')]
        with tempfile.TemporaryDirectory() as folder:
            har_path = Path(folder) / 'capture.har'
            har_path.write_text(json.dumps({'log': {'entries': entries}}),
                                encoding='utf-8')
            with patch('yyjh.capture.retrieve.protocol.derive',
                       return_value={'real_key': '0123456789abcdef'}):
                session = session_from_har(har_path)

        self.assertEqual(session['url'],
                         'https://wlfyios.whalegame.cn/api_command')
        self.assertEqual(session['account'], 'ios-account')
        self.assertEqual(session['session'], '9329965778')
        self.assertEqual(session['area'], '20')
        self.assertEqual(session['platform'], 'ios')
        self.assertEqual(session['headers']['ver'], '73670')
        self.assertEqual(envelope._platform_of(
            {'plat': 'ios'}, 'wlfyios.whalegame.cn'), 'ios')

    def test_decode_response_uses_extra_psw(self):
        """v73618+ 内层 psw 由 extra 下发：decode_response 要能用它解存档。"""
        from yyjh.core import xxtea

        account, area = 'acc-1', '31'
        psw, suffix = 'newpsw12', 'yoqkmrtj'
        save = {'ServerID': area, 'EncryptID': account,
                'MainRole': {'Name': 'x'}, 'Roles': [], 'Rnds': {}}
        inner_plain = zlib.compress(json.dumps(save).encode())
        inner_plain += b'\x00' * ((-len(inner_plain)) % 4)
        inner = xxtea._encrypt_py(inner_plain, psw + suffix)
        stage1 = base64.b64encode(b'00073618' + inner)
        stage1 += b'\x00' * ((-len(stage1)) % 4)
        key = 'Aa1Bb2Cc3Dd4Ee5F'
        real_key = '0123456789abcdef'
        cipher = xxtea._encrypt_py(stage1, key)
        payload = {
            'code': 0,
            'data': base64.b64encode(cipher).decode('ascii'),
            'extra': base64.b64encode(
                xxtea.encrypt(psw.encode('ascii'), real_key)).decode('ascii'),
        }
        session = {'protocol_key': real_key, 'platform': 'ios',
                   'area': area, 'account': account}
        data, version, inner_key = decode_response(payload, key, session)
        self.assertEqual(version, 73618)
        self.assertEqual(inner_key, psw + suffix)
        self.assertEqual(data['EncryptID'], account)


if __name__ == '__main__':
    unittest.main()
