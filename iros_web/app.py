"""IROS demo and seller workspace. All sales shown are illustrative."""

from flask import Flask, abort, redirect, render_template, url_for
from flask_osbi import OSBI
from business_demo import dashboard_data


def create_app(test_config=None):
    app = Flask(__name__)
    if test_config:
        app.config.update(test_config)
    OSBI(app)

    @app.get("/")
    def index():
        return render_template("index.html")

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
        if page not in {"charge", "streak", "privacy", "settings"}:
            abort(404)
        return render_template("business.html", section=page, **dashboard_data())

    @app.get("/business/access")
    def business_access():
        return redirect(url_for("business_overview"))

    @app.get("/personal/access")
    def personal_access():
        return render_template("access.html")

    @app.get("/health")
    def health():
        return {"status": "ok", "service": "iros-web"}

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001)
