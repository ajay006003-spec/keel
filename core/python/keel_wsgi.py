"""WSGI adapter for trusted Python implementations of a Keel migration contract."""
import json
import math
import re
from urllib.parse import urlsplit
from pathlib import Path


def scalar(value):
    if value is None or isinstance(value, (str, bool)):
        return True
    if type(value) is int:
        return abs(value) <= 9007199254740991
    return type(value) is float and math.isfinite(value)


def unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('Duplicate key')
    return result


def create_app(manifest, origin, handlers, authenticate, authorize, consume, limit=16384):
    """Callbacks are synchronous. Run behind trusted TLS, Host checks and timeouts."""
    u = urlsplit(origin)
    if (u.scheme != 'https' or not u.hostname or u.username is not None
            or origin != 'https://' + u.netloc or not 1 <= limit <= 1048576):
        raise ValueError('Expected a fixed HTTPS origin and bounded request size')
    spec = json.loads(Path(manifest).read_text(encoding='utf8'), object_pairs_hook=unique)
    if spec.get('schema') != 'keel-migration/v1' or not spec.get('operations'):
        raise ValueError('Expected migration.json')
    routes = {}
    for item in spec['operations']:
        path = item['route']
        if (not re.fullmatch('/api/[a-z0-9_-]+(?:/[a-z0-9_-]+)*', path)
                or path in routes or not callable(handlers.get(path))
                or item['auth'] not in ('session', 'bearer')):
            raise ValueError('Check operation bindings')
        for field in ('inputFields', 'outputFields'):
            keys = item[field]
            if (not isinstance(keys, list) or not keys or len(set(keys)) != len(keys)
                    or not all(re.fullmatch('[A-Za-z][A-Za-z0-9_]{0,63}', k) for k in keys)):
                raise ValueError('Invalid contract')
        if 'tenantField' in item and item['tenantField'] not in item['inputFields']:
            raise ValueError('Invalid tenant binding')
        routes[path] = (item, handlers[path])
    if not all(map(callable, (authenticate, authorize, consume))):
        raise ValueError('Missing access policy')

    def app(env, start_response):
        def send(status, encoded=b'{"error":"Request refused"}'):
            start_response(status, [('Content-Type', 'application/json'),
                                    ('Cache-Control', 'private, no-store'),
                                    ('X-Content-Type-Options', 'nosniff'),
                                    ('Content-Length', str(len(encoded)))])
            return [encoded]

        path = env.get('PATH_INFO', '')
        if path not in routes:
            return send('404 Not Found')
        op, execute = routes[path]
        if env.get('REQUEST_METHOD') != 'POST':
            return send('405 Method Not Allowed')
        if env.get('HTTP_ORIGIN') != origin:
            return send('403 Forbidden')
        if (env.get('HTTP_CONTENT_ENCODING') or
                env.get('CONTENT_TYPE', '').split(';')[0].strip().lower() != 'application/json'):
            return send('415 Unsupported Media Type')
        size = env.get('CONTENT_LENGTH', '')
        if not re.fullmatch('[0-9]{1,10}', size) or env.get('HTTP_TRANSFER_ENCODING'):
            return send('411 Length Required')
        if int(size) > limit:
            return send('413 Payload Too Large')
        if op['auth'] == 'bearer' and not re.fullmatch(
                r'Bearer [^\s]+', env.get('HTTP_AUTHORIZATION', ''), re.I):
            return send('401 Unauthorized')
        try:
            actor = authenticate(env, path, op['auth'])
            if not actor or not isinstance(actor.get('id'), str) or not actor['id'].strip():
                return send('401 Unauthorized')
            if consume(actor, path) is not True:
                return send('429 Too Many Requests')
            try:
                raw = env['wsgi.input'].read(int(size))
                if len(raw) != int(size):
                    raise ValueError()
                data = json.loads(raw.decode('utf-8'), object_pairs_hook=unique)
                if (not isinstance(data, dict) or set(data) != set(op['inputFields'])
                        or not all(map(scalar, data.values()))):
                    raise ValueError()
            except (ValueError, RecursionError):
                return send('400 Bad Request')
            tenant = op.get('tenantField')
            if tenant and (not isinstance(actor.get('tenant'), str)
                           or not actor['tenant'] or actor['tenant'] != data[tenant]):
                return send('403 Forbidden')
            if authorize(actor, data.copy(), path) is not True:
                return send('403 Forbidden')
            result = execute(actor, data)
            output = {k: result[k] for k in op['outputFields']}
            if not all(map(scalar, output.values())):
                raise ValueError()
            encoded = json.dumps(output, allow_nan=False, separators=(',', ':')).encode('utf-8')
        except Exception:
            return send('503 Service Unavailable')
        return send('200 OK', encoded)
    return app
