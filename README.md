# OmCTF.Polytech2026 Finals — Attack/Defense 🚩

> В репозитории представлены чекеры, исходники сервисов, разбор уязвимостей и сплоиты для сервисов NaVaibe и Заблужд.AI.

## Сервисы

- `navaibe/` — сервис NaVaibe
- `zabluzhdai/` — сервис Заблужд.AI

## Заблужд.AI

Платформа LLM-агентов: диалоги с ассистентом «ББМ» (llama.cpp + gemma-3-270m), MCP-серверы, API-токены, скиллы по стандарту Agent Skills.

```
zabluzhdai/
├── checker/   — чекер для ForcAD (hackerdom)
├── service/   — сервис целиком, `cd service && docker compose up -d`
└── sploits/   — эксплойты
```

Файл модели (`service/llm/models/gemma-3-270m-it-qat-Q4_0.gguf`, ~230 МБ) в репозиторий не кладём из-за ограничений GitHub — положите его перед сборкой образа `llm` (достаточно любого лёгкого GGUF).
