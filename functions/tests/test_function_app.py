import json

import function_app as fa


def test_three_functions_registered():
    names = {f.get_function_name() for f in fa.app.get_functions()}
    assert names == {"dispatcher", "worker", "recent"}


class Req:
    def __init__(self, origin, method="GET"):
        self.headers, self.method = {"Origin": origin}, method


def test_cors_only_for_allowed_origin(monkeypatch):
    monkeypatch.setattr(fa, "ALLOWED_ORIGIN", "https://site.example")
    assert fa._cors_headers(Req("https://site.example"))["Access-Control-Allow-Origin"] == "https://site.example"
    assert fa._cors_headers(Req("https://evil.example")) == {}


def test_recent_options_preflight(monkeypatch):
    monkeypatch.setattr(fa, "ALLOWED_ORIGIN", "https://site.example")
    r = fa.recent.build().get_user_function()(Req("https://site.example", "OPTIONS"))
    assert r.status_code == 204


def test_recent_returns_503_when_db_down(monkeypatch):
    monkeypatch.setattr(fa, "cosmos", lambda: (_ for _ in ()).throw(RuntimeError("down")))
    r = fa.recent.build().get_user_function()(Req("x"))
    assert r.status_code == 503 and json.loads(r.get_body())["error"] == "database_unavailable"
