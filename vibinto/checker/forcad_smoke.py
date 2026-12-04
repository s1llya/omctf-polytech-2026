#!/usr/bin/env python3
"""Local ForcAD v1.4.0 pfr CLI/exit-code smoke runner."""

import json
import re
import secrets
import string
import subprocess
import sys
from pathlib import Path

CHECKER = str(Path(__file__).with_name("checker.py"))
# ForcAD's Flag.generate after forcad-letter-flags.patch:
# service letter + 30 random letters + "=".
FLAG_RE = re.compile(r"^[A-Za-z]{31}=$")


def run(*args):
    result = subprocess.run([CHECKER, *args], capture_output=True, text=True, timeout=30)
    if result.returncode != 101:
        raise RuntimeError(f"{args[0]} returned {result.returncode}: {result.stderr or result.stdout}")
    return result.stdout.strip(), result.stderr.strip()


def main():
    host = sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1"
    run("check", host)
    for vuln, place in (("1", "note"), ("2", "secret_bio")):
        flag = "".join(secrets.choice(string.ascii_letters) for _ in range(31)) + "="
        if not FLAG_RE.fullmatch(flag):
            raise RuntimeError("smoke flag does not match [a-zA-Z]{31}=")
        # Emulate ForcAD pfr: stdout becomes public attack data, stderr becomes
        # private flag data and is passed back to GET.
        public, state = run("put", host, secrets.token_hex(20), flag, vuln)
        account = json.loads(state)
        if set(account) != {"id", "login", "password", "place"}:
            raise RuntimeError("PUT returned invalid private state")
        if account["place"] != place:
            raise RuntimeError(f"PUT used wrong place: {account['place']!r}")
        if place == "secret_bio" and account["id"] % 7 != 0:
            raise RuntimeError("secret bio flag was not placed on a 7th profile")
        if json.loads(public) != {"id": account["id"], "login": account["login"]}:
            raise RuntimeError("PUT returned invalid public attack data")
        if account["password"] in public or flag in public or flag in state:
            raise RuntimeError("PUT leaked a secret in checker output")
        run("get", host, state, flag, vuln)
    print("ForcAD v1.4.0: CHECK, PUT, GET = 101 (note + secret bio flags, [a-zA-Z]{31}=)")


if __name__ == "__main__":
    main()
