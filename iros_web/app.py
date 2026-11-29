"""IROS demo and seller workspace. All sales shown are illustrative."""

import os
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from flask import Flask, abort, redirect, render_template, request, url_for
from flask_osbi import OSBI
from werkzeug.middleware.proxy_fix import ProxyFix
from business_auth import BUSINESS_EXTRA_PAGES, register_business_auth
from business_demo import dashboard_data
from i18n import LANGUAGE_COOKIE, SUPPORTED_LANGUAGES, current_language, template_locale, translate
from voice_relay import register_voice_relay
from payments import SALES_PERIODS, read_seller_sales, register_payments


PRIVATE_LAN_NETWORKS = tuple(IPv4Network(network) for network in (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16",
))


def create_app(test_config=None):
    app = Flask(__name__)
    load_dotenv(Path(__file__).with_name(".env"))
    app.config['SECRET_KEY'] = os.getenv('IROS_SESSION_SECRET')
    # Only these public Firebase web settings may reach the browser.
    for key in ("FIREBASE_API_KEY", "FIREBASE_AUTH_DOMAIN", "FIREBASE_PROJECT_ID",
                "FIREBASE_APP_ID", "FIREBASE_APP_CHECK_SITE_KEY",
                "FIREBASE_APP_CHECK_DEBUG", "FIREBASE_APP_CHECK_DEBUG_LAN_HOST",
                "FIREBASE_LIVE_MODEL", "FIREBASE_TEXT_MODEL"):
        app.config[key] = os.getenv(key, "")
    if test_config:
        app.config.update(test_config)
    if os.getenv("IROS_TRUST_PROXY") == "1":
        # The container's Flask port is private. NGINX supplies this header.
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=0, x_proto=1)
    for key in ('PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET',
                'PAYPAL_PARTNER_MERCHANT_ID', 'PAYPAL_PARTNER_BN_CODE', 'PAYPAL_WEBHOOK_ID', 'PAYMENT_PUBLIC_URL'):
        app.config.setdefault(key, os.getenv(key, ''))
    OSBI(app)
    app.jinja_env.globals['t'] = translate
    app.context_processor(template_locale)
    register_payments(app)
    register_voice_relay(app, sales_periods=SALES_PERIODS, read_sales=lambda uid, period: read_seller_sales(app, uid, period))
    register_business_auth(app)

    @app.after_request
    def localized_page_headers(response):
        if response.status_code == 200 and response.mimetype == 'text/html':
            response.headers['Content-Language'] = current_language()
            response.vary.add('Cookie')
        return response

    @app.post('/language')
    def set_language():
        language = request.form.get('language')
        if language not in SUPPORTED_LANGUAGES:
            abort(400)
        target = request.form.get('next', '')
        if (not target.startswith('/') or target.startswith('//') or '\\' in target
                or any(ord(character) < 32 for character in target) or urlsplit(target).netloc):
            target = url_for('index')
        return language_redirect(target, language)

    def language_redirect(target, language):
        response = redirect(target, code=303)
        response.set_cookie(LANGUAGE_COOKIE, language, max_age=365 * 24 * 60 * 60,
                            httponly=True, samesite='Lax', secure=request.is_secure)
        return response

    def app_check_debug_mode():
        if app.config["FIREBASE_APP_CHECK_DEBUG"].lower() == "false":
            return False, False
        host = request.host.partition(":")[0]
        if host in {"localhost", "127.0.0.1"}:
            return True, False
        if host != app.config["FIREBASE_APP_CHECK_DEBUG_LAN_HOST"]:
            return False, False
        try:
            address = IPv4Address(host)
        except ValueError:
            return False, False
        lan_debug = any(address in network for network in PRIVATE_LAN_NETWORKS)
        return lan_debug, lan_debug

    @app.get("/business/voice-config")
    def business_voice_config():
        debug, lan_debug = app_check_debug_mode()
        fields = {"apiKey": "FIREBASE_API_KEY", "authDomain": "FIREBASE_AUTH_DOMAIN",
                  "projectId": "FIREBASE_PROJECT_ID", "appId": "FIREBASE_APP_ID"}
        missing = [key for name, key in fields.items()
                   if name != "authDomain" and not app.config[key]]
        if not debug and not app.config["FIREBASE_APP_CHECK_SITE_KEY"]:
            missing.append("FIREBASE_APP_CHECK_SITE_KEY")
        return {
            "firebase": {name: app.config[key] for name, key in fields.items()},
            "appCheckSiteKey": app.config["FIREBASE_APP_CHECK_SITE_KEY"],
            "appCheckDebug": debug,
            "appCheckDebugLan": lan_debug,
            "model": app.config["FIREBASE_LIVE_MODEL"] or "gemini-3.1-flash-live-preview",
            "textModel": app.config["FIREBASE_TEXT_MODEL"] or "gemini-3.5-flash-lite",
            "missing": missing,
        }, 200, {"Cache-Control": "no-store"}

    @app.get("/")
    def index():
        language = request.args.get("lang")
        if language in SUPPORTED_LANGUAGES:
            return language_redirect(url_for("index"), language)
        _, lan_debug = app_check_debug_mode()
        return render_template("index.html", lan_app_check_id=app.config["FIREBASE_APP_ID"] if lan_debug else "")

    @app.get("/offline-worker.js")
    def business_offline_worker():
        script = render_template("business_offline_worker.js", fallback=render_template("business_offline.html"))
        return script, 200, {"Content-Type": "text/javascript; charset=utf-8",
                             "Cache-Control": "no-store", "Vary": "Cookie"}

    @app.get("/business")
    def business_overview():
        return render_template("business.html", section="overview", **dashboard_data())

    @app.get("/business/my-store")
    def business_store():
        return render_template("business.html", section="store", **dashboard_data())

    @app.get("/business/history")
    def business_history():
        return render_template("business.html", section="history", **dashboard_data())

    @app.get("/business/<page>")
    def business_extra(page):
        if page not in BUSINESS_EXTRA_PAGES:
            abort(404)
        return render_template("business.html", section=page, **dashboard_data())

    @app.get("/personal/access")
    @app.get("/personal")
    def personal_access():
        return render_template("personal.html", section="overview")

    @app.get("/personal/<section>")
    def personal_section(section):
        if section not in {"pay", "purchases", "settings"}:
            abort(404)
        return render_template("personal.html", section=section)

    @app.get("/health")
    def health():
        return {"status": "ok", "service": "iros-web"}

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001)
