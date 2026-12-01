import { readFileSync } from 'node:fs';

function resolveJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (process.env.JWT_SECRET_FILE) {
    try {
      const value = readFileSync(process.env.JWT_SECRET_FILE, 'utf8').trim();
      if (value) return value;
    } catch {
    }
    throw new Error(`could not read JWT_SECRET_FILE=${process.env.JWT_SECRET_FILE}`);
  }
  if (process.env.NODE_ENV === 'test') return 'test-secret-not-for-production';
  throw new Error('missing required environment variable: JWT_SECRET (or JWT_SECRET_FILE)');
}

export function loadConfig() {
  const clickhouseUrl = process.env.CLICKHOUSE_URL || 'http://clickhouse:8123';
  const llmUrl = process.env.LLM_URL || 'http://llm:8080';
  const port = Number.parseInt(process.env.PORT || '3000', 10);
  const jwtSecret = resolveJwtSecret();

  return {
    port,
    clickhouseUrl,
    clickhouseDatabase: process.env.CLICKHOUSE_DB || 'zabluzh',
    llmUrl,
    llmModel: process.env.LLM_MODEL || 'gemma-3-270m',
    llmTimeoutMs: Number.parseInt(process.env.LLM_TIMEOUT_MS || '15000', 10),
    jwtSecret,
    jwtTtlSeconds: Number.parseInt(process.env.JWT_TTL_SECONDS || '86400', 10),
    imdsBaseUrl: process.env.IMDS_BASE_URL || 'http://169.254.169.254',
  };
}
