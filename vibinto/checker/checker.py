#!/usr/bin/env python3
"""Vibinto checker for ForcAD v1.4.0, pfr mode (stdlib only)."""

import http.cookiejar
import json
import os
from pathlib import Path
import secrets
import socket
import sys
import urllib.error
import urllib.parse
import urllib.request


OK, CORRUPT, MUMBLE, DOWN, CHECKER_ERROR = 101, 102, 103, 104, 110
CHARACTERS = json.loads((Path(__file__).parent / "characters.json").read_text(encoding="utf-8"))


class Verdict(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def require(condition, message, code=MUMBLE):
    if not condition:
        raise Verdict(code, message)


class Client:
    def __init__(self, host):
        port = int(os.environ.get("VIBINTO_PORT", "8080"))
        self.base = "http://%s:%d" % (host, port)
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def request(self, method, path, data=None, allowed=()):
        body = None if data is None else json.dumps(data, ensure_ascii=False).encode("utf-8")
        req = urllib.request.Request(self.base + path, data=body, method=method)
        if body is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with self.opener.open(req, timeout=5) as response:
                status = response.status
                raw = response.read(1024 * 1024)
        except urllib.error.HTTPError as error:
            status = error.code
            raw = error.read(1024 * 1024)
        except (urllib.error.URLError, TimeoutError, socket.timeout, ConnectionError) as error:
            raise Verdict(DOWN, "service connection failed: %s" % type(error).__name__) from None
        if status in allowed:
            return status, None
        require(200 <= status < 300, "HTTP %d on %s %s" % (status, method, path))
        try:
            return status, json.loads(raw)
        except (ValueError, UnicodeError):
            raise Verdict(MUMBLE, "invalid JSON on %s %s" % (method, path)) from None

    def api(self, method, path, data=None, allowed=()):
        return self.request(method, "/api" + path, data, allowed)


SECRET_BIO_EVERY = 7
SECRET_BIO_ATTEMPTS = 14


def register_account(client, character):
    password = secrets.token_urlsafe(27)
    status, registered = None, None
    for _ in range(5):
        login = character["nick"] + "_" + secrets.token_hex(3)
        status, registered = client.api("POST", "/register", {"login": login, "password": password}, allowed=(409,))
        if status != 409:
            break
    require(status == 201 and isinstance(registered, dict) and isinstance(registered.get("id"), int),
            "registration failed")
    client.api("POST", "/login", {"login": login, "password": password})
    _, before = client.api("GET", "/me")
    require(before.get("profile") is None, "new account already has profile")
    return {"id": registered["id"], "login": login, "password": password}


def fill_profile(client, character, note, secret_bio=""):
    profile = {key: character[key] for key in ("display_name", "age", "description", "photo_id")}
    profile["note"] = note
    profile["secret_bio"] = secret_bio
    client.api("PUT", "/profile", profile)
    _, me = client.api("GET", "/me")
    saved = me.get("profile", {})
    require(saved.get("note") == note, "private note was not saved")
    require(saved.get("secret_bio", "") == secret_bio, "secret bio was not saved")
    return me


def create_account(client, character, note, secret_bio=""):
    account = register_account(client, character)
    fill_profile(client, character, note, secret_bio)
    return account


def create_secret_bio_account(host, character, flag):
    """Place a flag in the secret bio of a profile whose id is divisible by 7.

    The service allocates ids sequentially. At most a few registrations are
    needed to reach the next multiple of seven; the cap protects the checker
    against pathological id jumps, and the last account is used as a fallback
    so the flag is never lost.
    """
    last = None
    for _ in range(SECRET_BIO_ATTEMPTS):
        client = Client(host)
        account = register_account(client, character)
        last = (client, account)
        if account["id"] % SECRET_BIO_EVERY == 0:
            fill_profile(client, character, "", flag)
            return account
    client, account = last
    fill_profile(client, character, "", flag)
    return account


def login(client, account):
    client.api("POST", "/login", {"login": account["login"], "password": account["password"]})
    _, me = client.api("GET", "/me")
    require(me.get("id") == account["id"], "session belongs to wrong account")
    return me


def assert_public_card(card, user_id=None, login=None, include_login=True):
    fields = {"id", "display_name", "age", "description", "photo_id"}
    if include_login:
        fields.add("login")
    require(isinstance(card, dict) and set(card) == fields,
            "public card has unexpected fields")
    require(isinstance(card["id"], int) and (user_id is None or card["id"] == user_id),
            "public card ID mismatch")
    if include_login:
        require(isinstance(card["login"], str) and (login is None or card["login"] == login),
                "public card login mismatch")
    return card


def public_card(client, user_id, login=None):
    _, card = client.api("GET", "/cards/%d" % user_id)
    return assert_public_card(card, user_id, login)


def check(host):
    a, b, outsider = Client(host), Client(host), Client(host)
    first = create_account(a, secrets.choice(CHARACTERS), "private-" + secrets.token_hex(10))
    second = create_account(b, secrets.choice(CHARACTERS), "private-" + secrets.token_hex(10))
    third = create_account(outsider, secrets.choice(CHARACTERS), "private-" + secrets.token_hex(10))

    # Check normal authentication, without requiring the CTF weaknesses to stay open.
    fresh = Client(host)
    status, _ = fresh.api("POST", "/login", {"login": first["login"], "password": secrets.token_urlsafe(27)}, allowed=(401,))
    require(status == 401, "unrelated password accepted")
    login(fresh, first)
    fresh.api("POST", "/logout", allowed=(204,))
    status, _ = fresh.api("GET", "/me", allowed=(401,))
    require(status == 401, "logout did not end session")

    card = public_card(a, second["id"], second["login"])
    require("private-" not in json.dumps(card), "private note leaked in card")
    _, feed = a.api("GET", "/feed")
    require("card" in feed and "exhausted" in feed, "feed response malformed")
    require(feed["card"] is not None, "feed empty despite other profiles")
    assert_public_card(feed["card"], include_login=False)
    require(feed["card"]["id"] != first["id"], "own card in feed")
    seen_id = feed["card"]["id"]
    _, next_feed = a.api("POST", "/skip", {"seen": [seen_id]})
    if next_feed.get("card") is not None:
        assert_public_card(next_feed["card"], include_login=False)
        require(next_feed["card"]["id"] not in (first["id"], seen_id), "skip repeated a card")

    _, heart = a.api("POST", "/hearts/%d" % second["id"])
    _, again = a.api("POST", "/hearts/%d" % second["id"])
    expected_pair = (min(first["id"], second["id"]), max(first["id"], second["id"]))
    for result in (heart, again):
        chat = result.get("chat", {})
        require((chat.get("user1"), chat.get("user2")) == expected_pair, "heart did not open expected chat")
        assert_public_card(chat.get("other"), second["id"], second["login"])
    _, chats = a.api("GET", "/chats")
    require(sum((item.get("user1"), item.get("user2")) == expected_pair for item in chats.get("chats", [])) == 1,
            "duplicate chat after repeated heart")
    for item in chats["chats"]:
        assert_public_card(item.get("other"))

    path = "/chat/%d/%d/messages" % (first["id"], second["id"])
    reverse = "/chat/%d/%d/messages" % (second["id"], first["id"])
    sent_text = "Привет, ночной город " + secrets.token_hex(5)
    _, sent = a.api("POST", path, {"body": sent_text})
    sent_id = sent.get("id") if isinstance(sent, dict) else None
    require(isinstance(sent_id, int), "message was not created")
    _, inbox = b.api("GET", reverse)
    require(any(m.get("id") == sent_id and m.get("body") == sent_text and m.get("sender_id") == first["id"]
                for m in inbox.get("messages", [])), "one-sided heart did not grant recipient access")
    reply_text = "Привет! " + secrets.token_hex(5)
    _, reply = b.api("POST", reverse, {"body": reply_text})
    reply_id = reply.get("id") if isinstance(reply, dict) else None
    require(isinstance(reply_id, int) and reply_id > sent_id, "reply was not created in order")
    _, received = a.api("GET", path + "?after=%d" % sent_id)
    require(any(m.get("id") == reply_id and m.get("body") == reply_text and m.get("sender_id") == second["id"]
                for m in received.get("messages", [])), "reply not delivered")
    status, _ = outsider.api("GET", path, allowed=(403, 404))
    require(status in (403, 404), "third account read a private chat")
    status, _ = outsider.api("POST", path, {"body": "intrusion"}, allowed=(403, 404))
    require(status in (403, 404), "third account wrote to a private chat")


def put(host, flag, vuln):
    # ForcAD passes vuln in [1..places]. Place 2 is the training "secret bio"
    # of a profile whose user id is divisible by 7; place 1 is the private note.
    place = "secret_bio" if str(vuln) == "2" else "note"
    if place == "secret_bio":
        account = create_secret_bio_account(host, secrets.choice(CHARACTERS), flag)
        check = Client(host)
        login(check, account)
        public_card(check, account["id"], account["login"])
    else:
        client = Client(host)
        account = create_account(client, secrets.choice(CHARACTERS), flag)
        public_card(client, account["id"], account["login"])
    # ForcAD pfr: stdout is attack_data, stderr is the private state passed to GET.
    public = {"id": account["id"], "login": account["login"]}
    state = dict(account, place=place)
    print(json.dumps(public, separators=(",", ":")), flush=True)
    print(json.dumps(state, separators=(",", ":")), file=sys.stderr, flush=True)


def get(host, state, flag):
    try:
        account = json.loads(state)
        require(isinstance(account["id"], int) and isinstance(account["login"], str)
                and isinstance(account["password"], str), "invalid checker state", CHECKER_ERROR)
    except (ValueError, TypeError, KeyError):
        raise Verdict(CHECKER_ERROR, "invalid checker state") from None
    place = account.get("place", "note")
    require(place in ("note", "secret_bio"), "invalid checker state", CHECKER_ERROR)
    client = Client(host)
    try:
        me = login(client, account)
    except Verdict as error:
        if error.code == MUMBLE:
            raise Verdict(CORRUPT, "stored account is unavailable") from None
        raise
    profile = me.get("profile")
    require(isinstance(profile, dict) and profile.get(place) == flag,
            "flag not found in %s" % place, CORRUPT)


def main(argv):
    require(len(argv) >= 3, "usage: checker.py check|put|get HOST ...", CHECKER_ERROR)
    action, host = argv[1:3]
    if action == "check":
        require(len(argv) == 3, "invalid check arguments", CHECKER_ERROR)
        check(host)
    elif action == "put":
        require(len(argv) == 6, "invalid put arguments", CHECKER_ERROR)
        put(host, argv[4], argv[5])
    elif action == "get":
        require(len(argv) == 6, "invalid get arguments", CHECKER_ERROR)
        get(host, argv[3], argv[4])
    else:
        raise Verdict(CHECKER_ERROR, "unknown action")
    return OK


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except Verdict as error:
        print(str(error), file=sys.stderr if error.code == CHECKER_ERROR else sys.stdout)
        sys.exit(error.code)
    except Exception as error:
        print("checker internal error: %s" % type(error).__name__, file=sys.stderr)
        sys.exit(CHECKER_ERROR)
