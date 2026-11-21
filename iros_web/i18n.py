"""Request language and the English messages shared by the web UI."""

import json
from pathlib import Path

from flask import has_request_context, request


LANGUAGE_COOKIE = 'iros_language'
LANGUAGES = (('es', 'Español'), ('en', 'English'))
SUPPORTED_LANGUAGES = dict(LANGUAGES)
with Path(__file__).with_name('translations').joinpath('en.json').open(encoding='utf-8') as file:
    ENGLISH = json.load(file)


def current_language():
    language = request.cookies.get(LANGUAGE_COOKIE) if has_request_context() else None
    return language if language in SUPPORTED_LANGUAGES else 'es'


def translate(message, **values):
    if current_language() == 'en':
        message = ENGLISH['templates'].get(message, message)
    return message.format_map(values) if values else message


def payment_message(message):
    return ENGLISH['payments'].get(message, message) if current_language() == 'en' else message


def template_locale():
    language = current_language()
    return {'language': language, 'languages': LANGUAGES,
            'browser_messages': ENGLISH['browser'] if language == 'en' else {}}
