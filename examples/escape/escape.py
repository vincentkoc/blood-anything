"""Exercise the host interpreter's standard library with an explicit quote flag."""

import html


def escape(text: str, quote: bool) -> str:
    return html.escape(text, quote=quote)
