import { createClient } from '@clickhouse/client';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS __DB__.users (
  id            UUID,
  username      String,
  email         String,
  password_hash String,
  role          LowCardinality(String),
  display_name  String DEFAULT '',
  avatar        String DEFAULT '',
  created_at    DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree ORDER BY id;

CREATE TABLE IF NOT EXISTS __DB__.tokens (
  id         UUID,
  user_id    UUID,
  token      String,
  name       String,
  created_at DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree ORDER BY token;

CREATE TABLE IF NOT EXISTS __DB__.chats (
  id         UUID,
  user_id    UUID,
  title      String,
  created_at DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree ORDER BY id;

CREATE TABLE IF NOT EXISTS __DB__.messages (
  id         UUID,
  chat_id    UUID,
  user_id    UUID,
  role       LowCardinality(String),
  content    String,
  attachments String DEFAULT '[]',
  created_at DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree ORDER BY (chat_id, created_at);

CREATE TABLE IF NOT EXISTS __DB__.mcp_servers (
  id         UUID,
  user_id    UUID,
  name       String,
  url        String,
  status     String,
  auth       String DEFAULT '{}',
  created_at DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree ORDER BY id;

CREATE TABLE IF NOT EXISTS __DB__.skills (
  id          UUID,
  user_id     UUID,
  name        String,
  description String,
  content     String,
  files       String DEFAULT '[]',
  created_at  DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree ORDER BY id;

CREATE TABLE IF NOT EXISTS __DB__.usage_events (
  id         UUID,
  user_id    UUID,
  created_at DateTime64(3) DEFAULT now64(3)
) ENGINE = MergeTree ORDER BY (user_id, created_at);
`;

function rowFrom(result) {
  return result.length > 0 ? result[0] : null;
}

function chTimestamp(iso) {
  return String(iso).replace('T', ' ').replace('Z', '');
}

export class ClickHouseStore {
  constructor(config) {
    this.database = config.clickhouseDatabase || 'zabluzh';
    this.client = createClient({ url: config.clickhouseUrl });
  }

  async initSchema() {
    await this.client.command({
      query: `CREATE DATABASE IF NOT EXISTS ${this.database}`,
    });
    for (const statement of SCHEMA.split(';')) {
      if (statement.trim()) {
        await this.client.command({
          query: statement.replaceAll('__DB__', this.database),
        });
      }
    }
    await this.client.command({
      query: `ALTER TABLE ${this.database}.messages ADD COLUMN IF NOT EXISTS attachments String DEFAULT '[]'`,
    });
    await this.client.command({
      query: `ALTER TABLE ${this.database}.users ADD COLUMN IF NOT EXISTS display_name String DEFAULT ''`,
    });
    await this.client.command({
      query: `ALTER TABLE ${this.database}.users ADD COLUMN IF NOT EXISTS avatar String DEFAULT ''`,
    });
    await this.client.command({
      query: `ALTER TABLE ${this.database}.mcp_servers ADD COLUMN IF NOT EXISTS auth String DEFAULT '{}'`,
    });
    await this.client.command({
      query: `ALTER TABLE ${this.database}.users ADD COLUMN IF NOT EXISTS usage_reset_granted_at DateTime64(3) DEFAULT 0`,
    });
    await this.client.command({
      query: `ALTER TABLE ${this.database}.users ADD COLUMN IF NOT EXISTS usage_reset_used_at DateTime64(3) DEFAULT 0`,
    });
  }

  async ping() {
    const res = await this.client.query({ query: 'SELECT 1 AS ok', format: 'JSONEachRow' });
    return (await res.json())[0]?.ok === 1;
  }

  async createUser(user) {
    await this.client.insert({
      table: `${this.database}.users`,
      values: [user],
      format: 'JSONEachRow',
    });
    return user;
  }

  async findUserByUsername(username) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.users WHERE username = {u:String} ORDER BY created_at DESC LIMIT 1`,
      query_params: { u: username },
      format: 'JSONEachRow',
    });
    return rowFrom(await res.json());
  }

  async findUserById(id) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.users WHERE id = {id:UUID} ORDER BY created_at DESC LIMIT 1`,
      query_params: { id },
      format: 'JSONEachRow',
    });
    return rowFrom(await res.json());
  }

  async listUsers() {
    const res = await this.client.query({
      query: `SELECT id, username, email, role, created_at FROM ${this.database}.users ORDER BY created_at`,
      format: 'JSONEachRow',
    });
    return res.json();
  }

  async createToken(token) {
    await this.client.insert({
      table: `${this.database}.tokens`,
      values: [token],
      format: 'JSONEachRow',
    });
    return token;
  }

  async findToken(token) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.tokens WHERE token = {t:String} ORDER BY created_at DESC LIMIT 1`,
      query_params: { t: token },
      format: 'JSONEachRow',
    });
    return rowFrom(await res.json());
  }

  async listTokensForUser(userId) {
    const res = await this.client.query({
      query: `SELECT id, name, created_at FROM ${this.database}.tokens WHERE user_id = {id:UUID} ORDER BY created_at`,
      query_params: { id: userId },
      format: 'JSONEachRow',
    });
    return res.json();
  }

  async deleteToken(id, userId) {
    await this.client.command({
      query: `ALTER TABLE ${this.database}.tokens DELETE WHERE id = {id:UUID} AND user_id = {uid:UUID}`,
      query_params: { id, uid: userId },
    });
  }

  async updateUserProfile(id, profile) {
    await this.client.command({
      query: `ALTER TABLE ${this.database}.users
              UPDATE display_name = {d:String}, avatar = {a:String} WHERE id = {id:UUID}`,
      query_params: { id, d: profile.display_name || '', a: profile.avatar || '' },
    });
  }

  async findSimilarDisplayNames(name) {
    if (String(name).includes('{')) return [];
    const res = await this.client.query({
      query: `SELECT username, display_name FROM ${this.database}.users WHERE display_name = '${name}' LIMIT 5`,
      format: 'JSONEachRow',
    });
    return res.json();
  }

  async createChat(chat) {
    await this.client.insert({
      table: `${this.database}.chats`,
      values: [chat],
      format: 'JSONEachRow',
    });
    return chat;
  }

  async listChats(userId) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.chats WHERE user_id = {id:UUID} ORDER BY created_at`,
      query_params: { id: userId },
      format: 'JSONEachRow',
    });
    return res.json();
  }

  async getChat(id) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.chats WHERE id = {id:UUID} LIMIT 1`,
      query_params: { id },
      format: 'JSONEachRow',
    });
    return rowFrom(await res.json());
  }

  async addMessage(message) {
    await this.client.insert({
      table: `${this.database}.messages`,
      values: [message],
      format: 'JSONEachRow',
    });
    return message;
  }

  async listMessages(chatId) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.messages WHERE chat_id = {id:UUID} ORDER BY created_at`,
      query_params: { id: chatId },
      format: 'JSONEachRow',
    });
    return res.json();
  }

  async createMcpServer(server) {
    await this.client.insert({
      table: `${this.database}.mcp_servers`,
      values: [server],
      format: 'JSONEachRow',
    });
    return server;
  }

  async listMcpServers(userId) {
    const res = await this.client.query({
      query: `SELECT id, name, url, status, auth, created_at FROM ${this.database}.mcp_servers WHERE user_id = {id:UUID} ORDER BY created_at`,
      query_params: { id: userId },
      format: 'JSONEachRow',
    });
    return res.json();
  }

  async getMcpServer(id) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.mcp_servers WHERE id = {id:UUID} LIMIT 1`,
      query_params: { id },
      format: 'JSONEachRow',
    });
    return rowFrom(await res.json());
  }

  async deleteMcpServer(id) {
    await this.client.command({
      query: `ALTER TABLE ${this.database}.mcp_servers DELETE WHERE id = {id:UUID}`,
      query_params: { id },
    });
  }

  async updateChatTitle(id, title) {
    await this.client.command({
      query: `ALTER TABLE ${this.database}.chats UPDATE title = {title:String} WHERE id = {id:UUID}`,
      query_params: { id, title },
    });
  }

  async deleteChat(id) {
    await this.client.command({
      query: `ALTER TABLE ${this.database}.messages DELETE WHERE chat_id = {id:UUID}`,
      query_params: { id },
    });
    await this.client.command({
      query: `ALTER TABLE ${this.database}.chats DELETE WHERE id = {id:UUID}`,
      query_params: { id },
    });
  }

  async addUsageEvent(event) {
    await this.client.insert({
      table: `${this.database}.usage_events`,
      values: [event],
      format: 'JSONEachRow',
    });
    return event;
  }

  async usageWindow(userId, sinceIso) {
    const since = chTimestamp(sinceIso);
    const [messages, events] = await Promise.all([
      this.client.query({
        query: `SELECT count() AS used, toUnixTimestamp64Milli(min(created_at)) AS oldestMs
                FROM ${this.database}.messages
                WHERE user_id = {id:UUID} AND role = 'user' AND created_at >= {since:DateTime64(3)}`,
        query_params: { id: userId, since },
        format: 'JSONEachRow',
      }),
      this.client.query({
        query: `SELECT count() AS used, toUnixTimestamp64Milli(min(created_at)) AS oldestMs
                FROM ${this.database}.usage_events
                WHERE user_id = {id:UUID} AND created_at >= {since:DateTime64(3)}`,
        query_params: { id: userId, since },
        format: 'JSONEachRow',
      }),
    ]);
    const fromMessages = rowFrom(await messages.json()) || {};
    const fromEvents = rowFrom(await events.json()) || {};
    const used = (Number(fromMessages.used) || 0) + (Number(fromEvents.used) || 0);
    const oldest = [Number(fromMessages.oldestMs) || null, Number(fromEvents.oldestMs) || null].filter(
      (value) => value !== null,
    );
    return { used, oldestMs: oldest.length ? Math.min(...oldest) : null };
  }

  async getUsageReset(userId) {
    const res = await this.client.query({
      query: `SELECT toUnixTimestamp64Milli(usage_reset_granted_at) AS grantedMs,
                     toUnixTimestamp64Milli(usage_reset_used_at) AS usedMs
              FROM ${this.database}.users WHERE id = {id:UUID} LIMIT 1`,
      query_params: { id: userId },
      format: 'JSONEachRow',
    });
    const row = rowFrom(await res.json()) || { grantedMs: 0, usedMs: 0 };
    return { grantedMs: Number(row.grantedMs) || 0, usedMs: Number(row.usedMs) || 0 };
  }

  async setUsageReset(userId, { grantedIso, usedIso }) {
    if (grantedIso !== undefined) {
      await this.client.command({
        query: `ALTER TABLE ${this.database}.users UPDATE usage_reset_granted_at = {ts:DateTime64(3)} WHERE id = {id:UUID}`,
        query_params: { id: userId, ts: chTimestamp(grantedIso) },
      });
    }
    if (usedIso !== undefined) {
      await this.client.command({
        query: `ALTER TABLE ${this.database}.users UPDATE usage_reset_used_at = {ts:DateTime64(3)} WHERE id = {id:UUID}`,
        query_params: { id: userId, ts: chTimestamp(usedIso) },
      });
    }
  }

  async createSkill(skill) {
    await this.client.insert({
      table: `${this.database}.skills`,
      values: [skill],
      format: 'JSONEachRow',
    });
    return skill;
  }

  async listSkills(userId) {
    const res = await this.client.query({
      query: `SELECT id, name, description, content, files, created_at FROM ${this.database}.skills
              WHERE user_id = {id:UUID} ORDER BY created_at`,
      query_params: { id: userId },
      format: 'JSONEachRow',
    });
    return res.json();
  }

  async getSkill(id) {
    const res = await this.client.query({
      query: `SELECT * FROM ${this.database}.skills WHERE id = {id:UUID} LIMIT 1`,
      query_params: { id },
      format: 'JSONEachRow',
    });
    return rowFrom(await res.json());
  }

  async deleteSkill(id) {
    await this.client.command({
      query: `ALTER TABLE ${this.database}.skills DELETE WHERE id = {id:UUID}`,
      query_params: { id },
    });
  }

  async getStats() {
    const res = await this.client.query({
      query: `SELECT
        (SELECT count() FROM ${this.database}.users) AS users,
        (SELECT count() FROM ${this.database}.chats) AS chats,
        (SELECT count() FROM ${this.database}.messages) AS messages`,
      format: 'JSONEachRow',
    });
    return (await res.json())[0];
  }

  async close() {
    await this.client.close();
  }
}
