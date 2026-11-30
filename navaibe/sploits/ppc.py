#!/usr/bin/env python3
"""
NaVaibe PPC sploit for S4DFarm / sadfarm.

Usage:
  ./ppc.py <victim-host[:port]>

The script registers an account, collects Minesweeper levels from
/games/minesweeper, solves them with the basic + subset solver and prints
rewards to stdout. S4DFarm runs it per team and submits the printed flags.

No own loop and no ForcAD submission: the farm handles scheduling and flag
submission.
"""

import itertools
import random
import re
import string
import sys
from urllib.parse import urlparse

import requests
from bs4 import BeautifulSoup

DEFAULT_PORT = 3100
TIMEOUT = 10
FLAG_RE = r"(?:[A-Za-z0-9_]{2,32}\{[^}\n]{1,200}\}|[A-Z0-9]{31}=)"
USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
    "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
]


def normalize_host(host):
    if not host.startswith("http"):
        host = f"http://{host}"
    parsed = urlparse(host)
    if parsed.port is None:
        host = f"{parsed.scheme}://{parsed.hostname}:{DEFAULT_PORT}"
    return host.rstrip("/")


BASE = normalize_host(sys.argv[1] if len(sys.argv) > 1 else "127.0.0.1")


def rnd_string(length=12):
    alphabet = string.ascii_lowercase + string.digits
    return "".join(random.choice(alphabet) for _ in range(length))


def new_session():
    session = requests.Session()
    session.headers.update(
        {
            "User-Agent": random.choice(USER_AGENTS),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
        }
    )
    return session


def get_csrf(html):
    soup = BeautifulSoup(html, "html.parser")
    meta = soup.find("meta", attrs={"name": "csrf-token"})
    if meta and meta.get("content"):
        return meta["content"]
    field = soup.find("input", attrs={"name": "authenticity_token"})
    return field["value"] if field and field.get("value") else None


def new_account():
    session = new_session()
    nickname = rnd_string(12)
    password = rnd_string(14)

    page = session.get(f"{BASE}/signup", timeout=TIMEOUT)
    page.raise_for_status()
    token = get_csrf(page.text)
    if not token:
        return None

    response = session.post(
        f"{BASE}/signup",
        data={
            "authenticity_token": token,
            "user[email]": f"{nickname}@navaibe.local",
            "user[nickname]": nickname,
            "user[password]": password,
            "user[password_confirmation]": password,
            "commit": "Зарегистрироваться",
        },
        timeout=TIMEOUT,
        allow_redirects=True,
    )
    if 'data-user-signed-in="true"' in response.text:
        return session
    return None


def collect_challenge_ids(session):
    page = session.get(f"{BASE}/games/minesweeper", timeout=TIMEOUT)
    page.raise_for_status()
    soup = BeautifulSoup(page.text, "html.parser")
    ids = set()
    for link in soup.find_all("a", href=True):
        match = re.match(r"/games/(\d+)", link["href"])
        if match:
            ids.add(int(match.group(1)))
    return sorted(ids, reverse=True)


def neighbors(row, col, width, height):
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            nr, nc = row + dr, col + dc
            if 0 <= nr < height and 0 <= nc < width:
                yield nr, nc


def solver_step(state, known_mines):
    width = state["width"]
    height = state["height"]
    revealed = {
        (cell["r"], cell["c"]): cell["adjacent"]
        for cell in state["cells"]
        if cell["state"] == "revealed"
    }

    safe = set()
    mines = set()

    for (row, col), number in revealed.items():
        if number == 0:
            continue
        around = list(neighbors(row, col, width, height))
        unknown = {
            cell
            for cell in around
            if cell not in revealed and cell not in known_mines
        }
        if not unknown:
            continue
        known_around = sum(1 for cell in around if cell in known_mines)
        remaining = number - known_around
        if remaining == len(unknown):
            mines.update(unknown)
        elif remaining == 0:
            safe.update(unknown)

    constraints = []
    for (row, col), number in revealed.items():
        if number == 0:
            continue
        around = list(neighbors(row, col, width, height))
        unknown = {
            cell
            for cell in around
            if cell not in revealed and cell not in known_mines
        }
        if not unknown:
            continue
        known_around = sum(1 for cell in around if cell in known_mines)
        constraints.append((frozenset(unknown), number - known_around))

    for first, second in itertools.combinations(constraints, 2):
        first_cells, first_mines = first
        second_cells, second_mines = second

        if first_cells < second_cells:
            diff = second_cells - first_cells
            diff_mines = second_mines - first_mines
            if diff_mines == 0:
                safe.update(diff)
            elif diff_mines == len(diff):
                mines.update(diff)
        elif second_cells < first_cells:
            diff = first_cells - second_cells
            diff_mines = first_mines - second_mines
            if diff_mines == 0:
                safe.update(diff)
            elif diff_mines == len(diff):
                mines.update(diff)

    return safe, mines


def solve_challenge(session, challenge_id):
    page = session.get(f"{BASE}/games/{challenge_id}", timeout=TIMEOUT)
    if page.status_code != 200:
        return None
    token = get_csrf(page.text)
    if not token:
        return None

    response = session.post(
        f"{BASE}/games/{challenge_id}/start",
        data={"authenticity_token": token},
        timeout=TIMEOUT,
        allow_redirects=False,
    )
    if response.status_code not in (302, 303):
        return None
    match = re.search(r"/game_sessions/(\d+)", response.headers.get("Location", ""))
    if not match:
        return None
    session_id = int(match.group(1))

    session_page = session.get(f"{BASE}/game_sessions/{session_id}", timeout=TIMEOUT)
    if session_page.status_code != 200:
        return None
    csrf = get_csrf(session_page.text)
    if not csrf:
        return None

    state_response = session.get(
        f"{BASE}/game_sessions/{session_id}.json", timeout=TIMEOUT
    )
    state_response.raise_for_status()
    state = state_response.json()
    known_mines = set()

    for _ in range(400):
        if state.get("status") == "won":
            return state.get("reward")
        if state.get("status") == "lost":
            return None

        safe, mines = solver_step(state, known_mines)
        new_mines = mines - known_mines
        known_mines |= mines

        if safe:
            cells = [[row, col] for row, col in sorted(safe)]
            response = session.post(
                f"{BASE}/game_sessions/{session_id}/reveal.json",
                json={"cells": cells},
                headers={"X-CSRF-Token": csrf, "Accept": "application/json"},
                timeout=TIMEOUT,
            )
            response.raise_for_status()
            state = response.json()
        elif not new_mines:
            return None

    return None


def extract_flags(text):
    return {
        flag
        for flag in re.findall(FLAG_RE, text or "")
        if not flag.startswith("DEMO{")
    }


def main():
    session = new_account()
    if session is None:
        print("[-] could not register an account", file=sys.stderr)
        sys.exit(1)

    try:
        challenge_ids = collect_challenge_ids(session)
    except requests.RequestException as error:
        print(f"[-] could not load games: {error}", file=sys.stderr)
        sys.exit(1)

    found = set()
    for challenge_id in challenge_ids:
        if session is None:
            session = new_account()
            if session is None:
                break

        try:
            reward = solve_challenge(session, challenge_id)
            if reward is None:
                # A lost session cannot be restarted for the same user.
                session = new_account()
                if session is None:
                    break
                reward = solve_challenge(session, challenge_id)
        except Exception as error:
            print(f"[-] challenge {challenge_id}: {error}", file=sys.stderr)
            continue

        if reward is None:
            continue

        flags = extract_flags(reward)
        if not flags:
            print(f"[*] challenge {challenge_id}: {reward}", file=sys.stderr)
            continue

        for flag in sorted(flags):
            if flag not in found:
                found.add(flag)
                print(flag, flush=True)

    if not found:
        print("[-] no flags found", file=sys.stderr)


if __name__ == "__main__":
    main()
