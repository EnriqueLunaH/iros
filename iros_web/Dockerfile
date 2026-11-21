# syntax=docker/dockerfile:1
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt ./
COPY --from=osbi /pyproject.toml /tmp/osbi/pyproject.toml
COPY --from=osbi /doc/flask.md /tmp/osbi/doc/flask.md
COPY --from=osbi /python/flask_osbi/ /tmp/osbi/python/flask_osbi/
RUN pip install --no-cache-dir /tmp/osbi -r requirements.txt 'gunicorn[gthread]==27.0.1' \
    && rm -rf /tmp/osbi \
    && useradd --system --no-create-home iros \
    && install -d -o iros -g iros /app/instance

COPY *.py ./
COPY templates/ ./templates/
COPY translations/ ./translations/
COPY static/ ./static/

USER iros
EXPOSE 5001
CMD ["gunicorn", "--bind", "0.0.0.0:5001", "--workers", "1", "--threads", "16", "app:app"]
