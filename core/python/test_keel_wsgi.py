from keel_wsgi import create_app
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
import json
import unittest


class Tests(unittest.TestCase):
    def test_policy(self):
        with TemporaryDirectory() as root:
            path = '/api/fee'
            origin = 'https://shop.example'
            op = dict(route=path, inputFields=['units', 'account'], outputFields=['fee'],
                      tenantField='account', auth='bearer')
            manifest = Path(root) / 'migration.json'
            manifest.write_text(json.dumps({'schema': 'keel-migration/v1', 'operations': [op]}))
            calls = []
            def execute(actor, data):
                calls.append(1)
                return {'fee': data['units'] * 3, 'internal': 19}
            def request(body=b'{"units":2,"account":"north"}', quota=True, **kwargs):
                app = create_app(manifest, origin, {path: execute},
                                 lambda env, *_: {'id': 'a', 'tenant': 'north'}
                                 if env.get('HTTP_AUTHORIZATION') == 'Bearer fixture' else None,
                                 lambda actor, data, route: type(data['units']) is int and 0 < data['units'] <= 10,
                                 lambda *_: quota)
                env = {'PATH_INFO': path, 'HTTP_ORIGIN': origin, 'CONTENT_TYPE': 'application/json',
                       'CONTENT_LENGTH': str(len(body)), 'HTTP_AUTHORIZATION': 'Bearer fixture',
                       'wsgi.input': BytesIO(body), 'REQUEST_METHOD': 'POST'}
                env.update(kwargs)
                codes = []
                result = app(env, lambda status, headers: codes.append(int(status.split()[0])))
                return codes[0], json.loads(result[0])
            self.assertEqual(request(), (200, {'fee': 6}))
            self.assertEqual(request(HTTP_AUTHORIZATION='Bearer wrong')[0], 401)
            self.assertEqual(request(HTTP_ORIGIN='https://other.example')[0], 403)
            self.assertEqual(request(CONTENT_LENGTH='999999')[0], 413)
            self.assertEqual(request(quota=False)[0], 429)
            self.assertEqual(request(b'{"units":2,"account":"south"}')[0], 403)
            self.assertEqual(request(b'{"units":1,"units":2,"account":"north"}')[0], 400)
            self.assertEqual(request(b'{"units":2,"account":"north","extra":3}')[0], 400)
            self.assertEqual(request(b'{"units":99,"account":"north"}')[0], 403)
            self.assertEqual(len(calls), 1)


if __name__ == '__main__':
    unittest.main()
