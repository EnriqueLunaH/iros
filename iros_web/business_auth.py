"""Firebase-backed access to the Business dashboard."""

from hashlib import sha256
from secrets import token_hex
from time import time
from urllib.parse import urlsplit

from flask import abort, make_response, redirect, render_template, request, url_for
from google.auth.exceptions import GoogleAuthError, TransportError
from itsdangerous import BadSignature, URLSafeSerializer

from voice_relay import TokenVerifier


BUSINESS_EXTRA_PAGES = {'analytics', 'charge', 'privacy', 'settings'}
COOKIE = 'iros_business_session'
PUBLIC_ENDPOINTS = {'business_access', 'business_session', 'business_voice_config', 'voice_live'}


def register_business_auth(app):
    app.secret_key = app.secret_key or token_hex(32)
    signer = URLSafeSerializer(app.secret_key, salt=COOKIE)
    verifier = TokenVerifier(app.config)

    def current_session():
        cookie = request.cookies.get(COOKIE)
        if not cookie:
            return None
        try:
            data = signer.loads(cookie)
        except BadSignature:
            return None
        if data['project'] == verifier.project and data['expires'] > time():
            return data
        return None

    def is_business_request():
        return request.path == '/business' or request.path.startswith('/business/')

    @app.before_request
    def require_business_session():
        if (is_business_request() and request.endpoint and request.endpoint not in PUBLIC_ENDPOINTS
                and not current_session()):
            return redirect(url_for('business_access', next=request.full_path.removesuffix('?')))

    @app.after_request
    def business_cache_headers(response):
        if is_business_request() and request.endpoint not in {'business_voice_config', 'voice_live'}:
            response.headers['Cache-Control'] = 'no-store'
            response.vary.add('Cookie')
        return response

    @app.get('/business/access')
    def business_access():
        target = request.args.get('next', '')
        overview = url_for('business_overview')
        dashboard_paths = {overview, url_for('business_store'), url_for('business_history')}
        dashboard_paths.update(url_for('business_extra', page=page) for page in BUSINESS_EXTRA_PAGES)
        if (not target.startswith('/') or target.startswith('//') or '\\' in target
                or any(ord(character) < 32 for character in target)
                or urlsplit(target).path not in dashboard_paths):
            target = overview
        if current_session():
            return redirect(target)
        return render_template('business_access.html', target=target)

    @app.route('/business/session', methods=['POST', 'DELETE'])
    def business_session():
        if request.headers.get('Origin') != request.host_url.rstrip('/'):
            abort(403)
        response = make_response('', 204)
        cookie_options = {'path': url_for('business_overview'), 'secure': request.is_secure,
                          'httponly': True, 'samesite': 'Lax'}
        if request.method == 'DELETE':
            response.delete_cookie(COOKIE, **cookie_options)
            return response

        scheme, _, token = request.headers.get('Authorization', '').partition(' ')
        if scheme.lower() != 'bearer' or not token or len(token) > 8192:
            abort(401)
        if not verifier.project:
            abort(503)
        fingerprint = sha256(token.encode()).hexdigest()
        existing = current_session()
        if existing and existing['token_hash'] == fingerprint:
            return response
        try:
            identity = verifier.verify_identity(token)
        except TransportError:
            abort(503)
        except (ValueError, GoogleAuthError):
            abort(401)
        remaining = identity['exp'] - int(time())
        if identity.get('firebase', {}).get('sign_in_provider') != 'google.com' or remaining <= 0:
            abort(401)
        data = {'project': verifier.project, 'uid': identity['sub'],
                'expires': identity['exp'], 'token_hash': fingerprint}
        response.set_cookie(COOKIE, signer.dumps(data), max_age=remaining, **cookie_options)
        return response
