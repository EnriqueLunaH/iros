"""Iros marketing site. The interactive product preview never processes payments."""

from flask import Flask, render_template
from flask_osbi import OSBI


def create_app():
    app = Flask(__name__)
    OSBI(app)

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/business/access")
    def business_access():
        return render_template("access.html", account="Business", business=True)

    @app.get("/personal/access")
    def personal_access():
        return render_template("access.html", account="Personal", business=False)

    @app.get("/health")
    def health():
        return {"status": "ok", "service": "iros-web"}

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5001)
