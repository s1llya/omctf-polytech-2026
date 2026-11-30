# Сервис "NaVaibe"

## Что внутри

- `service/` — основной сервис + `docker-compose.yml`.
- `checker/` — ForcAD чекер.
- `sploits/` — рабочие эксплойты и описания уязвимостей.

## Кратко про уязвимости

- Broken auth (`service/app/models/user.rb`): пароль проверяется по длине, а
  не по bcrypt. Можно войти под любым существующим ником с паролем от 6
  символов. Эксплойт: `sploits/auth_bypass.py`.
- Predictable share token (`service/app/models/post.rb`): `share_token`
  считается как `MD5(post.id)`, а `/share/:token` не проверяет владельца.
  Эксплойт: `sploits/share_token.py`.
- Message IDOR (`service/app/controllers/messages_controller.rb`):
  `/messages/:id` отдаёт сообщение любому авторизованному пользователю.
  Эксплойт: `sploits/message_idor.py`.
- PPC-приз «Сапёра» (`service/app/controllers/game_sessions_controller.rb`):
  уровень и награда публичны; решивший получает приз. Автоматизация:
  `sploits/ppc.py`.

Закрыто: IDOR на `/posts/:id`, mass assignment `role`.

## Как поднять локально

1. Перейти в `service/`.
2. Запустить `docker compose up -d --build`.
3. Проверить `curl http://127.0.0.1:3100/up`.

Демо-аккаунтов и предзаготовленного контента нет: пользователи, посты,
сообщения и уровни создаются чекером. Для ручного входа используйте
`/signup`.

Чекер и пример задачи ForcAD — в `checker/README.md`. Сплоиты в формате
S4DFarm и PPC-солвер — в `sploits/README.md`.

## ⭐ Интересный факт

> В этом сервисе абсолютно ноль строчек кода написано человеком — весь проект
> полностью сгенерирован с помощью модели **DeepSeek V4.1 Flash**
> (provider `opencode-go`, model `deepseek-v4.1-flash`). Вручную производилось
> только тестирование сервиса и постановка требований.
