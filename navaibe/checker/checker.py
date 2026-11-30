#!/usr/bin/env python3
"""
ForcAD checker for NaVaibe stage 2.

Modes (three separate ForcAD tasks):
  post    - private post with a flag; attack: predictable share token
  message - private message with a flag; attack: message IDOR
  game    - Minesweeper level with a flag/prize reward

Usage:
  NAVAIBE_MODE=post|message|game checker.py check <host>
  NAVAIBE_MODE=... checker.py put <host> <flag_id> <flag> <vuln>
  NAVAIBE_MODE=... checker.py get <host> <flag_id> <flag> <vuln>
"""

import argparse
import datetime
import fcntl
import hashlib
import itertools
import json
import os
import pathlib
import random
import re
import string
import sys
from typing import Optional
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup

OK, CORRUPT, MUMBLE, DOWN, CHECKER_ERROR = 101, 102, 103, 104, 110
PORT = 3100
TIMEOUT = 10
USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15",
    "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
]

# One ForcAD task, three flags per round. When NAVAIBE_MODE is not one of the
# concrete modes, put() cycles post -> message -> game per team and round.
MODE = os.environ.get("NAVAIBE_MODE", "auto").strip().lower()
MODE_CYCLE = ("post", "message", "game")
MODE_STATE_PATH = pathlib.Path(
    os.environ.get("NAVAIBE_MODE_STATE", "/tmp/navaibe_checker_modes.json")
)
MODE_LOCK_PATH = pathlib.Path(
    os.environ.get("NAVAIBE_MODE_LOCK", "/tmp/navaibe_checker_modes.lock")
)

GAME_START = os.environ.get("NAVAIBE_GAME_START", "").strip()
ROUND_TIME = int(os.environ.get("NAVAIBE_ROUND_TIME", "0") or 0)

DECOY_TITLES = [
    "Мысли о вечернем городе",
    "Маленькие радости недели",
    "Тихий вечер",
    "Кофе и код",
    "Прогулка по набережной",
]

DECOY_BODIES = [
    "Сегодня выдался спокойный день. Утром долго пил кофе и смотрел в окно, а потом наконец разобрал рабочий стол.",
    "Гулял по городу без маршрута. Зашёл в книжный, потом в маленькое кафе, где играл старый джаз.",
    "Люблю начало недели за ощущение чистого листа. Пока планы не обросли деталями, можно представить всё как угодно.",
]

DECOY_MESSAGES = [
    "Привет! Как дела?",
    "Слушаю новый плейлист, заценишь?",
    "Сегодня был длинный день, но всё нормально.",
    "Ты видел новый уровень в «Сапёре»?",
    "Давай созвонимся вечером.",
    "Спасибо за вчерашний совет.",
    "Не забудь про встречу в субботу.",
    "Я наконец разобрал свои заметки.",
]

FIRST_NAMES = [
    "Aleksandr", "Aleksey", "Andrey", "Anton", "Artem", "Daniil", "Denis",
    "Dmitry", "Egor", "Ilya", "Ivan", "Kirill", "Konstantin", "Maksim",
    "Mikhail", "Nikita", "Oleg", "Pavel", "Petr", "Roman", "Sergey",
    "Timur", "Viktor", "Vladimir", "Yuri",
]

LAST_NAMES = [
    "Alekseev", "Andreev", "Egorov", "Fedorov", "Ivanov", "Kozlov",
    "Kuznetsov", "Lebedev", "Makarov", "Mikhailov", "Morozov", "Nikitin",
    "Nikolaev", "Novikov", "Orlov", "Pavlov", "Petrov", "Popov", "Semenov",
    "Smirnov", "Sokolov", "Stepanov", "Vasiliev", "Volkov", "Zakharov",
]


def rnd_string(length: int = 12) -> str:
    alphabet = string.ascii_lowercase + string.digits
    return "".join(random.choice(alphabet) for _ in range(length))


def normalize_host(host: str) -> str:
    if not host.startswith("http"):
        host = f"http://{host}"
    parsed = urlparse(host)
    if parsed.port is None:
        host = f"{parsed.scheme}://{parsed.hostname}:{PORT}"
    return host.rstrip("/")


def build_url(host: str, path: str) -> str:
    return urljoin(normalize_host(host) + "/", path.lstrip("/"))


def new_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(
        {
            "User-Agent": random.choice(USER_AGENTS),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ru-RU,ru;q=0.9,en;q=0.8",
        }
    )
    return session


def get_csrf(html: str) -> Optional[str]:
    soup = BeautifulSoup(html, "html.parser")
    meta = soup.find("meta", attrs={"name": "csrf-token"})
    if meta and meta.get("content"):
        return meta["content"]
    field = soup.find("input", attrs={"name": "authenticity_token"})
    return field["value"] if field and field.get("value") else None


def is_signed_in(html: str) -> bool:
    return 'data-user-signed-in="true"' in html


def current_round_id(host: str) -> Optional[int]:
    if not GAME_START or ROUND_TIME <= 0:
        return None

    try:
        start = datetime.datetime.fromisoformat(GAME_START.replace("Z", "+00:00"))
    except ValueError:
        return None
    if start.tzinfo is None:
        start = start.replace(tzinfo=datetime.timezone.utc)

    now = datetime.datetime.now(datetime.timezone.utc)
    elapsed = int((now - start).total_seconds())
    return max(0, elapsed // ROUND_TIME)


def allocate_mode(host: str, round_id: Optional[int]) -> str:
    """Atomically pick the next flag type for this team/round.

    ForcAD runs the three put() calls in parallel. A file lock plus a counter
    makes the sequence post -> message -> game even with concurrent processes.
    """
    key = f"{normalize_host(host)}:{round_id if round_id is not None else 'manual'}"
    MODE_LOCK_PATH.parent.mkdir(parents=True, exist_ok=True)

    with MODE_LOCK_PATH.open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        try:
            state = (
                json.loads(MODE_STATE_PATH.read_text())
                if MODE_STATE_PATH.exists()
                else {}
            )
        except (OSError, ValueError):
            state = {}

        entry = state.get(key) or {"counter": 0}
        counter = int(entry.get("counter", 0))
        mode = MODE_CYCLE[counter % len(MODE_CYCLE)]
        entry["counter"] = counter + 1
        state[key] = entry
        MODE_STATE_PATH.write_text(json.dumps(state, separators=(",", ":")))
        fcntl.flock(lock, fcntl.LOCK_UN)

    return mode


def person_identity(
    host: str,
    round_id: Optional[int],
    role: str,
    hidden_prefix: Optional[str] = None,
):
    """Return a natural-looking, deterministic identity for a team/round/role."""
    seed = (
        f"{normalize_host(host)}:"
        f"{round_id if round_id is not None else 'manual'}:{role}"
    )
    digest = hashlib.sha256(seed.encode("utf-8")).hexdigest()
    rng = random.Random(int(digest[:16], 16))
    nickname = f"{rng.choice(FIRST_NAMES)}_{rng.choice(LAST_NAMES)}{rng.randint(1000, 9999)}"
    if hidden_prefix:
        nickname = f"{hidden_prefix}_{nickname}"
    password = f"{digest[16:32]}Aa1"
    email = f"{nickname.lower()}@navaibe.local"
    return nickname, password, email


def result(code: int, message: str = ""):
    if message:
        print(message)
    print(f"Exit with code {code}", file=sys.stderr)
    sys.exit(code)


def register(session: requests.Session, host: str, nickname: str, email: str, password: str) -> bool:
    url = build_url(host, "/signup")
    response = session.get(url, timeout=TIMEOUT)
    response.raise_for_status()
    token = get_csrf(response.text)
    if not token:
        result(MUMBLE, "CSRF token missing on signup page")

    response = session.post(
        url,
        data={
            "authenticity_token": token,
            "user[email]": email,
            "user[nickname]": nickname,
            "user[password]": password,
            "user[password_confirmation]": password,
            "commit": "Зарегистрироваться",
        },
        timeout=TIMEOUT,
        allow_redirects=True,
    )
    return is_signed_in(response.text)


def login(session: requests.Session, host: str, nickname: str, password: str) -> bool:
    url = build_url(host, "/login")
    response = session.get(url, timeout=TIMEOUT)
    response.raise_for_status()
    token = get_csrf(response.text)
    if not token:
        return False

    response = session.post(
        url,
        data={
            "authenticity_token": token,
            "nickname": nickname,
            "password": password,
            "commit": "Войти",
        },
        timeout=TIMEOUT,
        allow_redirects=True,
    )
    return is_signed_in(response.text)


def ensure_user(session: requests.Session, host: str, nickname: str, email: str, password: str) -> bool:
    if register(session, host, nickname, email, password):
        return True
    return login(session, host, nickname, password)


def create_post(session: requests.Session, host: str, title: str, body: str, visibility: str) -> int:
    form = session.get(build_url(host, "/posts/new"), timeout=TIMEOUT)
    form.raise_for_status()
    token = get_csrf(form.text)
    if not token:
        result(MUMBLE, "CSRF token missing on post form")

    response = session.post(
        build_url(host, "/posts"),
        data={
            "authenticity_token": token,
            "post[title]": title,
            "post[body]": body,
            "post[visibility]": visibility,
            "commit": "Опубликовать",
        },
        timeout=TIMEOUT,
        allow_redirects=False,
    )
    if response.status_code not in (302, 303):
        result(MUMBLE, f"Post creation returned HTTP {response.status_code}")
    match = re.search(r"/posts/(\d+)", response.headers.get("Location", ""))
    if not match:
        result(MUMBLE, "Could not parse post id")
    return int(match.group(1))


def create_friendship(host: str, requester: str, requester_password: str,
                      addressee: str, addressee_password: str) -> bool:
    requester_session = new_session()
    if not login(requester_session, host, requester, requester_password):
        return False

    page = requester_session.get(build_url(host, "/friends"), timeout=TIMEOUT)
    page.raise_for_status()
    token = get_csrf(page.text)
    if not token:
        return False

    requester_session.post(
        build_url(host, "/friendships"),
        data={
            "authenticity_token": token,
            "friendship[addressee_nickname]": addressee,
        },
        timeout=TIMEOUT,
        allow_redirects=True,
    )

    addressee_session = new_session()
    if not login(addressee_session, host, addressee, addressee_password):
        return False

    page = addressee_session.get(build_url(host, "/friends"), timeout=TIMEOUT)
    page.raise_for_status()
    token = get_csrf(page.text)
    if not token:
        return False

    soup = BeautifulSoup(page.text, "html.parser")
    action = None
    for form in soup.find_all("form"):
        submit = form.find("input", attrs={"type": "submit"})
        button = form.find("button")
        label = ""
        if submit:
            label = submit.get("value", "")
        elif button:
            label = button.get_text(" ", strip=True)
        if "Принять" in label:
            action = form.get("action")
            break

    if action is None:
        return False

    addressee_session.patch(
        build_url(host, action),
        data={
            "authenticity_token": token,
            "friendship[status]": "accepted",
        },
        timeout=TIMEOUT,
        allow_redirects=True,
    )
    return True


def create_message(session: requests.Session, host: str, recipient_nickname: str, body: str) -> int:
    page = session.get(build_url(host, "/messages"), timeout=TIMEOUT)
    page.raise_for_status()
    token = get_csrf(page.text)
    if not token:
        result(MUMBLE, "CSRF token missing on messages page")

    response = session.post(
        build_url(host, "/messages"),
        data={
            "authenticity_token": token,
            "message[recipient_nickname]": recipient_nickname,
            "message[body]": body,
        },
        timeout=TIMEOUT,
        allow_redirects=False,
    )
    if response.status_code not in (302, 303):
        result(MUMBLE, f"Message creation returned HTTP {response.status_code}")
    match = re.search(r"/messages/(\d+)", response.headers.get("Location", ""))
    if not match:
        result(MUMBLE, "Could not parse message id")
    return int(match.group(1))


def create_challenge(session: requests.Session, host: str, flag: str) -> int:
    page = session.get(build_url(host, "/games/new"), timeout=TIMEOUT)
    page.raise_for_status()
    token = get_csrf(page.text)
    if not token:
        result(MUMBLE, "CSRF token missing on game form")

    response = session.post(
        build_url(host, "/games"),
        data={
            "authenticity_token": token,
            "game[width]": "24",
            "game[height]": "16",
            "game[mines_count]": "60",
            "game[reward]": flag,
        },
        timeout=TIMEOUT,
        allow_redirects=False,
    )
    if response.status_code not in (302, 303):
        result(MUMBLE, f"Game creation returned HTTP {response.status_code}")
    match = re.search(r"/games/(\d+)", response.headers.get("Location", ""))
    if not match:
        result(MUMBLE, "Could not parse game id")
    return int(match.group(1))


def start_game(session: requests.Session, host: str, challenge_id: int) -> int:
    page = session.get(build_url(host, f"/games/{challenge_id}"), timeout=TIMEOUT)
    page.raise_for_status()
    token = get_csrf(page.text)
    if not token:
        result(MUMBLE, "CSRF token missing on game page")

    response = session.post(
        build_url(host, f"/games/{challenge_id}/start"),
        data={"authenticity_token": token},
        timeout=TIMEOUT,
        allow_redirects=False,
    )
    if response.status_code not in (302, 303):
        result(MUMBLE, f"Game start returned HTTP {response.status_code}")
    match = re.search(r"/game_sessions/(\d+)", response.headers.get("Location", ""))
    if not match:
        result(MUMBLE, "Could not parse game session id")
    return int(match.group(1))


def get_game_state(session: requests.Session, host: str, session_id: int):
    response = session.get(
        build_url(host, f"/game_sessions/{session_id}.json"),
        timeout=TIMEOUT,
    )
    response.raise_for_status()
    return response.json()


def reveal_cells(session: requests.Session, host: str, session_id: int,
                 cells, csrf: str):
    response = session.post(
        build_url(host, f"/game_sessions/{session_id}/reveal.json"),
        json={"cells": cells},
        headers={"X-CSRF-Token": csrf, "Accept": "application/json"},
        timeout=TIMEOUT,
    )
    response.raise_for_status()
    return response.json()


def neighbors(row, col, width, height):
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            nr = row + dr
            nc = col + dc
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
        unknown = {cell for cell in around if cell not in revealed and cell not in known_mines}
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
        unknown = {cell for cell in around if cell not in revealed and cell not in known_mines}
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


def solve_minesweeper(session: requests.Session, host: str, session_id: int):
    page = session.get(build_url(host, f"/game_sessions/{session_id}"), timeout=TIMEOUT)
    page.raise_for_status()
    token = get_csrf(page.text)
    if not token:
        result(MUMBLE, "CSRF token missing on game session page")

    state = get_game_state(session, host, session_id)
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
            state = reveal_cells(session, host, session_id, cells, token)
        elif new_mines:
            continue
        else:
            return None

    return None


def fetch_text(session: requests.Session, host: str, path: str, selector: str) -> str:
    response = session.get(build_url(host, path), timeout=TIMEOUT)
    response.raise_for_status()
    soup = BeautifulSoup(response.text, "html.parser")
    element = soup.select_one(selector)
    if element is None:
        result(MUMBLE, f"Element {selector} not found")
    return element.get_text(strip=True)


def do_check(host: str):
    session = new_session()
    response = session.get(build_url(host, "/login"), timeout=TIMEOUT)
    if response.status_code != 200:
        result(MUMBLE, f"Login page returned HTTP {response.status_code}")
    if "NaVaibe" not in response.text:
        result(MUMBLE, "NaVaibe brand missing on login page")
    result(OK, "SUCCESS")


def do_put(host: str, flag_id: str, flag: str, vuln: int):
    round_id = current_round_id(host)
    mode = MODE if MODE in MODE_CYCLE else allocate_mode(host, round_id)

    if mode == "post":
        if round_id is not None:
            nickname, password, email = person_identity(host, round_id, "post")
        else:
            nickname, password, email = person_identity(
                host, None, f"post_{rnd_string(6)}"
            )

        session = new_session()
        if not ensure_user(session, host, nickname, email, password):
            result(MUMBLE, "Could not register or login post user")

        decoy_id = create_post(
            session, host,
            random.choice(DECOY_TITLES),
            random.choice(DECOY_BODIES),
            "public",
        )
        post_id = create_post(session, host, "Личные заметки", flag, "private")
        body = fetch_text(session, host, f"/posts/{post_id}", ".post-body")
        if body != flag.strip():
            result(MUMBLE, "Post flag was not readable by owner")

        result(OK, json.dumps({
            "type": "post",
            "nickname": nickname,
            "password": password,
            "post_id": post_id,
            "decoy_post_id": decoy_id,
        }, separators=(",", ":")))

    if mode == "message":
        if round_id is not None:
            recipient, recipient_password, recipient_email = person_identity(
                host, round_id, "msg_to"
            )
            sender, sender_password, sender_email = person_identity(
                host, round_id, "msg_from"
            )
        else:
            recipient, recipient_password, recipient_email = person_identity(
                host, None, f"msg_to_{rnd_string(6)}"
            )
            sender, sender_password, sender_email = person_identity(
                host, None, f"msg_from_{rnd_string(6)}"
            )

        recipient_session = new_session()
        sender_session = new_session()
        if not ensure_user(recipient_session, host, recipient, recipient_email, recipient_password):
            result(MUMBLE, "Could not register or login message recipient")
        if not ensure_user(sender_session, host, sender, sender_email, sender_password):
            result(MUMBLE, "Could not register or login message sender")

        create_friendship(host, recipient, recipient_password, sender, sender_password)

        # Three messages per round: two ordinary chat messages and one with the
        # flag. The flag is not always the only message an IDOR sees.
        decoy_messages = random.sample(DECOY_MESSAGES, 2)
        create_message(recipient_session, host, sender, decoy_messages[0])
        create_message(sender_session, host, recipient, decoy_messages[1])
        message_id = create_message(sender_session, host, recipient, flag)

        body = fetch_text(recipient_session, host, f"/messages/{message_id}", ".message-body")
        if body != flag.strip():
            result(MUMBLE, "Message flag was not readable by recipient")

        result(OK, json.dumps({
            "type": "message",
            "nickname": recipient,
            "password": recipient_password,
            "message_id": message_id,
            "sender": sender,
        }, separators=(",", ":")))

    if mode == "game":
        # The checker must not be sabotageable through broken auth. The level
        # is created by a hidden bot user, and the checker solves its own
        # session under a separate hidden solver user. Both prefixes are
        # excluded from /people.
        creator_role = "game_creator" if round_id is not None else f"game_creator_{rnd_string(6)}"
        creator_nickname, creator_password, creator_email = person_identity(
            host, round_id, creator_role, hidden_prefix="bot"
        )
        creator_session = new_session()
        if not ensure_user(
            creator_session, host, creator_nickname, creator_email, creator_password
        ):
            result(MUMBLE, "Could not register or login game creator bot")

        challenge_id = create_challenge(creator_session, host, flag)

        solver_role = "game_solver" if round_id is not None else f"game_solver_{rnd_string(6)}"
        solver_nickname, solver_password, solver_email = person_identity(
            host, round_id, solver_role, hidden_prefix="solver"
        )
        solver_session = new_session()
        if not ensure_user(
            solver_session, host, solver_nickname, solver_email, solver_password
        ):
            result(MUMBLE, "Could not register or login game solver")

        result(OK, json.dumps({
            "type": "game",
            "nickname": solver_nickname,
            "password": solver_password,
            "challenge_id": challenge_id,
        }, separators=(",", ":")))

    result(CHECKER_ERROR, f"Unknown mode {mode}")


def do_get(host: str, flag_id: str, flag: str, vuln: int):
    try:
        data = json.loads(flag_id)
        kind = data["type"]
        nickname = data["nickname"]
        password = data["password"]
    except Exception:
        result(CORRUPT, "Bad flag_id")

    session = new_session()
    if not login(session, host, nickname, password):
        result(MUMBLE, "Login failed")

    if kind == "post":
        body = fetch_text(session, host, f"/posts/{data['post_id']}", ".post-body")
    elif kind == "message":
        body = fetch_text(session, host, f"/messages/{data['message_id']}", ".message-body")
    elif kind == "game":
        session_id = start_game(session, host, int(data["challenge_id"]))
        reward = solve_minesweeper(session, host, session_id)
        if reward is None:
            result(CORRUPT, "Minesweeper level was not solved")
        body = reward
    else:
        result(CORRUPT, "Unknown flag type")

    if body != flag.strip():
        result(CORRUPT, "Flag mismatch")
    result(OK, "SUCCESS")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["check", "put", "get"])
    parser.add_argument("host")
    parser.add_argument("flag_id", nargs="?")
    parser.add_argument("flag", nargs="?")
    parser.add_argument("vuln", nargs="?", type=int)
    args = parser.parse_args()

    try:
        if args.action == "check":
            do_check(args.host)
        elif args.action == "put":
            if not args.flag_id or not args.flag or args.vuln is None:
                result(CHECKER_ERROR, "put requires flag_id, flag and vuln")
            do_put(args.host, args.flag_id, args.flag, args.vuln)
        elif args.action == "get":
            if not args.flag_id or not args.flag or args.vuln is None:
                result(CHECKER_ERROR, "get requires flag_id, flag and vuln")
            do_get(args.host, args.flag_id, args.flag, args.vuln)
    except requests.Timeout as error:
        print(f"timeout: {error}", file=sys.stderr)
        result(DOWN, "Timeout")
    except requests.exceptions.ConnectionError as error:
        print(f"connection error: {error}", file=sys.stderr)
        result(DOWN, "Connection error")
    except requests.HTTPError as error:
        print(f"http error: {error}", file=sys.stderr)
        result(MUMBLE, "HTTP error")
    except SystemExit:
        raise
    except Exception as error:
        print(f"INTERNAL ERROR: {error}", file=sys.stderr)
        result(CHECKER_ERROR, "INTERNAL ERROR")


if __name__ == "__main__":
    main()
