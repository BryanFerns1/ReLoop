"""Response helpers for the enveloped API."""

from __future__ import annotations


def data(response):
    body = response.json()
    assert body.get("success") is True, body
    return body["data"]


def items(response):
    return data(response)["items"]


def error_code(response) -> str:
    body = response.json()
    assert body.get("success") is False, body
    return body["error"]["code"]
