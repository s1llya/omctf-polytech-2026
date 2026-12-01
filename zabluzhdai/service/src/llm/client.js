export const BBM_SYSTEM_PROMPT =
  'Ты — ББМ, ассистент платформы «Заблужд.AI». Отвечай развёрнуто (3–6 предложений), по-русски.';

export const BBM_FALLBACK = 'ББМ задумалась и ничего не ответила.';

export function createLlmClient(config) {
  return {
    async chatComplete(messages, { maxTokens = 400, temperature = 0.4 } = {}) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.llmTimeoutMs);
      try {
        const response = await fetch(`${config.llmUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            model: config.llmModel,
            messages,
            max_tokens: maxTokens,
            temperature,
            stream: false,
          }),
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`llm responded ${response.status}`);
        }
        const data = await response.json();
        return data.choices?.[0]?.message?.content?.trim() ?? '';
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
