#!/usr/bin/env python3
"""Заблужд.AI checker (hackerdom protocol).

Actions and arguments (see ForcAD / Hackerdom checksystem):
    checker.py check <host>
    checker.py put   <host> <flag_id> <flag> <place>
    checker.py get   <host> <flag_id> <flag> <place>

The checker drives the real product flow: it registers/logs in a user, opens a
chat with the ББМ agent, asks a question, and for PUT plants the flag inside a
chat message. GET re-authenticates with the handle printed by PUT and reads the
flag back.

Пароли: у каждого аккаунта — свой случайный пароль из `secrets`; по имени
пользователя его вычислить нельзя. Хэндл, напечатанный PUT, содержит логин,
диалог и пароль, поэтому GET входит тем же аккаунтом.
"""

from __future__ import annotations

import json
import os
import random
import re
import secrets
import sys
from http.client import HTTPConnection, HTTPException, RemoteDisconnected
from ipaddress import ip_address

OK, CORRUPT, MUMBLE, DOWN, CHECKER_ERROR = 101, 102, 103, 104, 110

CHAT_ID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$", re.IGNORECASE)

USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 Edg/133.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36 Edg/136.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36 Edg/138.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:135.0) Gecko/20100101 Firefox/135.0",
    "Mozilla/5.0 (Windows NT 10.0; WOW64; rv:139.0) Gecko/20100101 Firefox/139.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:142.0) Gecko/20100101 Firefox/142.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36 Vivaldi/7.1",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:134.0) Gecko/20100101 Firefox/134.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:141.0) Gecko/20100101 Firefox/141.0",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36 Edg/137.0.0.0",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0",
    "Mozilla/5.0 (X11; Linux x86_64; rv:135.0) Gecko/20100101 Firefox/135.0",
    "Mozilla/5.0 (X11; Fedora; Linux x86_64; rv:138.0) Gecko/20100101 Firefox/138.0",
    "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:141.0) Gecko/20100101 Firefox/141.0",
    "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; CrOS aarch64 15183.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPad; CPU OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (iPad; CPU OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1",
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 15; SM-S928B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36",
    "Mozilla/5.0 (Android 14; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0",
]
USER_AGENT = random.choice(USER_AGENTS)

LIMIT = 256 * 1024

# Degraded reply the app stores when the LLM backend fails. Treated as MUMBLE
# so a dead agent is detected instead of being masked by a placeholder.
BBM_FALLBACK = "ББМ задумалась и ничего не ответила."

# Each checker action has checker_timeout (40s). The message endpoint waits for
# LLM inference, so the HTTP timeout must comfortably exceed the app's own LLM
# timeout (15s) but stay well below the action budget.
HTTP_TIMEOUT = 25.0

QUESTIONS = [
    "Объясни простыми словами, что такое флаг и зачем он вообще нужен.",
    "Расскажи коротко о себе: кто ты, что умеешь и чем можешь помочь.",
    "Объясни, почему небо днём синее, а на закате становится красным.",
    "Придумай красивое имя для кота и объясни, почему оно подходит.",
    "Опиши, какая обычно бывает погода осенью, и как к ней подготовиться.",
    "Посчитай, сколько будет два плюс два, и объясни ответ на пальцах.",
    "Расскажи простыми словами, что такое интернет и как он работает.",
    "Объясни, зачем нужен будильник и как правильно вставать по утрам.",
    "Перечисли, что ты умеешь делать, и приведи примеры своих ответов.",
    "Расскажи пошагово, как правильно заварить вкусный чай дома.",
    "Объясни, почему зимой холодно, а летом тепло, и как это связано с солнцем.",
    "Расскажи, что такое солнце и почему без него не было бы жизни на Земле.",
    "Посоветуй, с чего начать учиться программировать и что делать в первый месяц.",
    "Объясни, почему вода так важна для человека и всего живого на планете.",
    "Придумай кличку для собаки и расскажи, как её лучше приучать к дому.",
    "Объясни, зачем люди спят и что будет, если совсем не спать.",
    "Расскажи, чем книга отличается от фильма и что лучше выбрать вечером.",
    "Подскажи, как выбрать хороший подарок другу на день рождения.",
    "Объясни, почему трава и листья зелёные, а не какого-то другого цвета.",
    "Расскажи простыми словами, что такое время и почему оно идёт вперёд.",
    "Объясни, как ухаживать за комнатными растениями, чтобы они не засохли.",
    "Расскажи, что такое музыка и почему она так сильно влияет на настроение.",
    "Объясни, зачем человеку нужен спорт и с каких тренировок лучше начать.",
    "Расскажи пошагово, как испечь блины, чтобы они не пригорели.",
    "Объясни, чем деревня отличается от города и где комфортнее жить.",
    "Расскажи, почему идёт дождь, откуда берутся капли и куда они исчезают.",
    "Объясни, зачем людям нужен язык и как появилась человеческая речь.",
    "Посоветуй, как подготовиться к экзамену и ничего не забыть в день сдачи.",
    "Расскажи, что такое настоящая дружба и как её отличить от знакомства.",
    "Объясни, зачем нужны книги и почему их полезно читать каждый день.",
    "Расскажи простыми словами, как устроен компьютер внутри и из чего он состоит.",
    "Подскажи, как правильно почистить картошку и ничего при этом не порезать.",
    "Объясни, почему ночью видно луну и почему она меняет свою форму.",
    "Расскажи, что такое деньги, откуда они взялись и зачем нужны людям.",
    "Посоветуй, как выбрать интересную книгу, если совсем не знаешь авторов.",
    "Объясни, чем осень отличается от весны и что происходит с природой.",
    "Расскажи, зачем нужны правила в обществе и что будет, если их убрать.",
    "Объясни, что такое робот и чем он отличается от обычной машины.",
    "Расскажи пошагово, как сварить яйцо, чтобы оно получилось всмятку.",
    "Объясни, почему людям снятся сны и что происходит с мозгом во сне.",
    "Расскажи, что такое работа и почему людям важно заниматься любимым делом.",
    "Подскажи, как заварить кофе в домашних условиях, если нет кофемашины.",
    "Объясни, зачем нужна школа и какие предметы пригодятся в жизни больше всего.",
    "Расскажи, зачем нужна утренняя зарядка и из каких упражнений её собрать.",
    "Объясни, что такое облако и почему из одних облаков идёт дождь, а из других нет.",
    "Подскажи, как выбрать удобную обувь на каждый день и на зиму.",
    "Объясни, почему кошки мурлычут и что они хотят этим сказать человеку.",
    "Расскажи простыми словами, что такое алгоритм, и приведи бытовой пример.",
    "Посоветуй, как сэкономить время в течение дня и всё успевать.",
    "Объясни, что такое наука и зачем учёные проводят эксперименты.",
    "Расскажи, зачем людям нужен интернет и как он изменил повседневную жизнь.",
    "Объясни, почему море солёное и откуда в нём столько воды.",
    "Подскажи, как вырастить помидор на балконе и что для этого нужно.",
    "Расскажи, почему надо чистить зубы два раза в день и что будет без этого.",
    "Объясни, что такое планета и чем Земля отличается от других планет.",
    "Посоветуй, как выбрать недорогой и надёжный телефон для повседневных задач.",
    "Объясни, что такое история и почему важно знать, что было раньше.",
    "Расскажи, зачем нужны музеи и что интересного там можно увидеть.",
    "Объясни, чем театр отличается от кино и куда лучше сходить в выходные.",
    "Подскажи, как написать вежливое письмо бабушке или старому другу.",
    "Объясни, почему осенью листья падают с деревьев и куда они деваются.",
    "Расскажи простыми словами, что такое математика и зачем она нужна в жизни.",
    "Посоветуй, какой фильм выбрать на вечер для спокойного просмотра.",
    "Объясни, что такое космос и почему в нём так холодно и пусто.",
    "Расскажи, зачем людям нужен отпуск и как его провести с пользой.",
    "Объясни, откуда берётся река и почему она не заканчивается со временем.",
    "Подскажи, как приготовить простой салат из овощей на ужин.",
    "Объясни, почему после дождя бывает радуга и из каких цветов она состоит.",
    "Расскажи, что такое искусство и зачем люди рисуют картины и лепят скульптуры.",
    "Посоветуй, какое мороженое выбрать в жару и почему оно так быстро тает.",
    "Объясни, откуда берётся ветер и почему он иногда бывает таким сильным.",
    "Расскажи, зачем людям нужны сны и можно ли их запомнить после пробуждения.",
    "Объясни, что такое вкус и почему еда бывает солёной, кислой и сладкой.",
    "Посоветуй, с чего начать учиться рисовать, если раньше никогда не пробовал.",
    "Объясни, почему птицы умеют летать, а человек без самолёта — нет.",
    "Расскажи простыми словами, что такое экономика и зачем нужны налоги.",
    "Подскажи, как выбрать хороший чай в магазине и не переплатить.",
    "Объясни, что такое здоровье и что нужно делать, чтобы его сохранить.",
    "Расскажи, зачем нужен режим дня и как его наладить, если всё время сбивается.",
    "Объясни простыми словами, из чего складывается погода и как её предсказывают.",
    "Подскажи, как испечь простой пирог с яблоками, если опыта почти нет.",
    "Объясни, почему вода мокрая и почему она принимает форму сосуда.",
    "Расскажи, что такое энергия и откуда она берётся в розетке и в еде.",
    "Посоветуй, как выбрать удобный рюкзак для учёбы или поездок.",
    "Объясни, что такое техника и как она помогала людям в разные времена.",
    "Расскажи, зачем нужны каникулы и как их провести, чтобы не заскучать.",
    "Объясни, почему во время дождя пахнет по-особенному и откуда этот запах.",
    "Подскажи, как сварить простой овощной суп на обед всей семье.",
    "Объясни, почему снег белый, а лёд прозрачный, хотя это одно и то же вещество.",
    "Расскажи, что такое гитара и почему она так популярна у начинающих музыкантов.",
    "Посоветуй, как выбрать велосипед для города и на что смотреть в первую очередь.",
    "Объясни, зачем люди путешествуют и что полезного дают дальние поездки.",
    "Расскажи, зачем нужен порядок в комнате и как его поддерживать без усилий.",
    "Объясни, что такое тишина и почему она важна для отдыха и работы.",
    "Посоветуй, как выбрать наушники для музыки и фильмов в пределах разумной цены.",
    "Объясни, почему иногда снятся кошмары и что с этим можно сделать.",
    "Расскажи, что такое забота и как её проявляют близкие люди каждый день.",
    "Подскажи, как вырастить цветок в горшке и как часто его поливать.",
    "Объясни простыми словами, что такое память и почему мы всё забываем.",
    "Расскажи, зачем людям нужны вопросы и как правильно их задавать.",
    "Объясни, что такое радость и от каких простых вещей она появляется.",
    "Подскажи, как придумать интересную историю, если есть только одна идея.",
    "Объясни, почему важно учиться всю жизнь, а не только в школе и институте.",
]


class Verdict(Exception):
    def __init__(self, code: int, public: str, detail: str = ""):
        super().__init__(detail)
        self.code = code
        self.public = public


def request(host, port, method, path, token=None, body=None):
    client = HTTPConnection(host, port, timeout=HTTP_TIMEOUT)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    payload = None
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    if body is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(body).encode("utf-8")
    try:
        client.request(method, path, payload, headers)
        response = client.getresponse()
        if response.status in (502, 503, 504):
            raise Verdict(DOWN, "Сервис недоступен", f"{method} -> HTTP {response.status}")
        raw = response.read(LIMIT + 1)
    except (OSError, RemoteDisconnected) as error:
        raise Verdict(DOWN, "Нет соединения с сервисом", type(error).__name__) from error
    except HTTPException as error:
        raise Verdict(MUMBLE, "Некорректный HTTP-ответ", type(error).__name__) from error
    finally:
        client.close()
    if len(raw) > LIMIT:
        raise Verdict(MUMBLE, "Ответ слишком большой")
    data = None
    if raw:
        try:
            data = json.loads(raw)
        except ValueError:
            data = None
    return response.status, data


def random_username():
    return "u" + secrets.token_hex(8)


def random_password():
    return secrets.token_urlsafe(18)


def ensure_user(host, port, username, password):
    status, _ = request(host, port, "POST", "/api/auth/register",
                        body={"username": username, "password": password})
    if status not in (201, 409):
        raise Verdict(MUMBLE, "Регистрация недоступна", f"HTTP {status}")
    status, data = request(host, port, "POST", "/api/auth/login",
                           body={"username": username, "password": password})
    if status != 200 or not isinstance(data, dict) or not isinstance(data.get("token"), str):
        raise Verdict(MUMBLE, "Не удалось войти", f"HTTP {status}")
    return data["token"]


def create_chat(host, port, token):
    status, data = request(host, port, "POST", "/api/chats", token, {"title": "Проверка"})
    if status != 201 or not isinstance(data, dict) or "chat" not in data:
        raise Verdict(MUMBLE, "Не удалось создать диалог", f"HTTP {status}")
    chat = data["chat"]
    if not isinstance(chat, dict) or not isinstance(chat.get("id"), str):
        raise Verdict(MUMBLE, "Некорректный диалог")
    chat_id = chat["id"]
    if not CHAT_ID_RE.match(chat_id):
        raise Verdict(MUMBLE, "Некорректный идентификатор диалога")
    return chat_id


def post_message(host, port, token, chat_id, content):
    status, data = request(host, port, "POST", f"/api/chats/{chat_id}/messages", token,
                           {"content": content})
    if status != 201 or not isinstance(data, dict):
        raise Verdict(MUMBLE, "Не удалось отправить сообщение", f"HTTP {status}")
    return data


def read_messages(host, port, token, chat_id):
    status, data = request(host, port, "GET", f"/api/chats/{chat_id}", token)
    if status == 404:
        return None
    if status == 403:
        raise Verdict(MUMBLE, "Доступ к диалогу запрещён", "HTTP 403")
    if status == 401:
        raise Verdict(MUMBLE, "Сессия не принята сервисом", "HTTP 401")
    if status != 200 or not isinstance(data, dict):
        raise Verdict(MUMBLE, "Не удалось прочитать диалог", f"HTTP {status}")
    messages = data.get("messages")
    if not isinstance(messages, list):
        raise Verdict(MUMBLE, "Некорректная история диалога")
    for message in messages:
        if not isinstance(message, dict) or not isinstance(message.get("content"), str):
            raise Verdict(MUMBLE, "Некорректные сообщения в диалоге")
    return messages


def check(host, port):
    username = random_username()
    password = random_password()
    token = ensure_user(host, port, username, password)
    chat_id = create_chat(host, port, token)
    question = random.choice(QUESTIONS)
    data = post_message(host, port, token, chat_id, question)

    assistant = data.get("assistant")
    if not isinstance(assistant, dict) or assistant.get("role") != "assistant":
        raise Verdict(MUMBLE, "ББМ не ответила")
    content = assistant.get("content")
    if not isinstance(content, str) or not content.strip():
        raise Verdict(MUMBLE, "Пустой ответ ББМ")
    if content.strip() == BBM_FALLBACK:
        raise Verdict(MUMBLE, "ББМ недоступна (заглушка вместо ответа)")

    messages = read_messages(host, port, token, chat_id)
    if messages is None:
        raise Verdict(MUMBLE, "Диалог исчез после создания")
    stored = [m["content"].strip() for m in messages if m.get("role") == "assistant"]
    if not any(text and text != BBM_FALLBACK for text in stored):
        raise Verdict(MUMBLE, "Ответ ББМ не сохранился в истории")

    status, data = request(host, port, "GET", "/api/chats", token)
    if status != 200 or not isinstance(data, dict):
        raise Verdict(MUMBLE, "Список диалогов недоступен", f"HTTP {status}")
    chats = data.get("chats")
    if not isinstance(chats, list):
        raise Verdict(MUMBLE, "Список диалогов недоступен", f"HTTP {status}")
    if not any(isinstance(c, dict) and c.get("id") == chat_id for c in chats):
        raise Verdict(MUMBLE, "Диалог отсутствует в списке")
    return "OK"


def put(host, port, flag_id, flag, place):
    username = random_username()
    password = random_password()
    token = ensure_user(host, port, username, password)
    chat_id = create_chat(host, port, token)
    post_message(host, port, token, chat_id, f"Пожалуйста, сохрани важное: {flag}")

    # Убеждаемся, что флаг действительно сохранён, а не потерялся.
    messages = read_messages(host, port, token, chat_id)
    if messages is None:
        raise Verdict(MUMBLE, "Диалог исчез сразу после создания")
    if not any(flag in (m.get("content") or "") for m in messages):
        raise Verdict(MUMBLE, "Флаг не сохранился в диалоге")

    # Хэндл печатается main() и становится flag_id для GET: в нём возвращаем
    # логин, диалог и случайный пароль, чтобы GET вошёл тем же аккаунтом.
    return f"{username}:{chat_id}:{password}"


def get(host, port, handle, flag, place):
    parts = handle.split(":")
    if len(parts) != 3:
        raise Verdict(CHECKER_ERROR, "Некорректный флаг-хэндл из раунда PUT")
    username, chat_id, password = parts
    if not username or not chat_id or not password:
        raise Verdict(CHECKER_ERROR, "Некорректный флаг-хэндл из раунда PUT")
    if not CHAT_ID_RE.match(chat_id):
        raise Verdict(CHECKER_ERROR, "Некорректный флаг-хэндл из раунда PUT")

    status, data = request(host, port, "POST", "/api/auth/login",
                           body={"username": username, "password": password})
    if status == 401:
        # Учётная запись флага исчезла или изменена — данные раунда испорчены.
        raise Verdict(CORRUPT, "Флаг-аккаунт недоступен", "HTTP 401")
    if status == 404:
        raise Verdict(MUMBLE, "API входа недоступно", "HTTP 404")
    if status != 200 or not isinstance(data, dict) or not data.get("token"):
        raise Verdict(MUMBLE, "Не удалось войти под флаг-пользователем", f"HTTP {status}")
    token = data["token"]

    messages = read_messages(host, port, token, chat_id)
    if messages is None:
        raise Verdict(CORRUPT, "Флаг-диалог отсутствует")
    if not any(flag in (m.get("content") or "") for m in messages):
        raise Verdict(CORRUPT, "Флаг не найден в диалоге")
    return "OK"


def run(args):
    if not args or args[0] not in ("check", "put", "get"):
        raise Verdict(CHECKER_ERROR, "Неизвестное действие")
    action = args[0]
    try:
        host = str(ip_address(args[1]))
        port = int(os.environ.get("ZABLUZH_CHECKER_PORT", "30300"))
        if not 1 <= port <= 65535:
            raise ValueError()
    except (IndexError, ValueError) as error:
        raise Verdict(CHECKER_ERROR, "Некорректные параметры запуска") from error

    if action == "check":
        if len(args) != 2:
            raise Verdict(CHECKER_ERROR, "check принимает только host")
        return check(host, port)

    if len(args) != 5:
        raise Verdict(CHECKER_ERROR, f"{action} принимает host flag_id flag place")
    flag_id, flag, place = args[2], args[3], args[4]
    if not flag_id or not flag or not place:
        raise Verdict(CHECKER_ERROR, "Пустые аргументы флага")
    if not place.isdigit():
        raise Verdict(CHECKER_ERROR, "Номер места должен быть числом")
    if action == "put":
        return put(host, port, flag_id, flag, place)
    return get(host, port, flag_id, flag, place)


def main():
    try:
        result = run(sys.argv[1:])
        print(result)
        return OK
    except Verdict as verdict:
        print(verdict.public)
        if str(verdict):
            print(verdict, file=sys.stderr)
        return verdict.code
    except Exception as error:  # noqa: BLE001
        print("Непредвиденная ошибка чекера")
        print(type(error).__name__, file=sys.stderr)
        return CHECKER_ERROR


if __name__ == "__main__":
    sys.exit(main())
