import { randomUUID } from 'node:crypto';

export class MemoryStore {
  constructor() {
    this.users = [];
    this.tokens = [];
    this.chats = [];
    this.messages = [];
    this.mcpServers = [];
    this.skills = [];
    this.usageEvents = [];
  }

  async initSchema() {}

  async ping() {
    return true;
  }

  async createUser(user) {
    const row = { id: user.id || randomUUID(), created_at: new Date().toISOString(), ...user };
    this.users.push(row);
    return row;
  }

  async findUserByUsername(username) {
    return [...this.users].reverse().find((u) => u.username === username) || null;
  }

  async findUserById(id) {
    return this.users.find((u) => u.id === id) || null;
  }

  async listUsers() {
    return this.users.map(({ password_hash, ...rest }) => rest);
  }

  async createToken(token) {
    const row = { created_at: new Date().toISOString(), ...token };
    this.tokens.push(row);
    return row;
  }

  async findToken(token) {
    return this.tokens.find((t) => t.token === token) || null;
  }

  async listTokensForUser(userId) {
    return this.tokens.filter((t) => t.user_id === userId);
  }

  async deleteToken(id, userId) {
    this.tokens = this.tokens.filter((t) => !(t.id === id && t.user_id === userId));
  }

  async updateUserProfile(id, profile) {
    const user = this.users.find((u) => u.id === id);
    if (user) {
      user.display_name = profile.display_name || '';
      user.avatar = profile.avatar || '';
    }
  }

  async findSimilarDisplayNames(name) {
    return this.users
      .filter((u) => (u.display_name || '').toLowerCase().includes(String(name).toLowerCase()))
      .slice(0, 5)
      .map((u) => ({ username: u.username, display_name: u.display_name || '' }));
  }

  async createChat(chat) {
    const row = { created_at: new Date().toISOString(), ...chat };
    this.chats.push(row);
    return row;
  }

  async listChats(userId) {
    return this.chats.filter((c) => c.user_id === userId);
  }

  async getChat(id) {
    return this.chats.find((c) => c.id === id) || null;
  }

  async addMessage(message) {
    const row = { created_at: new Date().toISOString(), ...message };
    this.messages.push(row);
    return row;
  }

  async addUsageEvent(event) {
    const row = { created_at: new Date().toISOString(), ...event };
    this.usageEvents.push(row);
    return row;
  }

  async listMessages(chatId) {
    return this.messages.filter((m) => m.chat_id === chatId);
  }

  async getStats() {
    return { users: this.users.length, chats: this.chats.length, messages: this.messages.length };
  }

  async createMcpServer(server) {
    const row = { created_at: new Date().toISOString(), ...server };
    this.mcpServers.push(row);
    return row;
  }

  async listMcpServers(userId) {
    return this.mcpServers.filter((s) => s.user_id === userId);
  }

  async getMcpServer(id) {
    return this.mcpServers.find((s) => s.id === id) || null;
  }

  async deleteMcpServer(id) {
    this.mcpServers = this.mcpServers.filter((s) => s.id !== id);
  }

  async updateChatTitle(id, title) {
    const chat = this.chats.find((c) => c.id === id);
    if (chat) chat.title = title;
  }

  async deleteChat(id) {
    this.chats = this.chats.filter((c) => c.id !== id);
    this.messages = this.messages.filter((m) => m.chat_id !== id);
  }

  async usageWindow(userId, sinceIso) {
    const since = new Date(sinceIso).getTime();
    const inWindow = [
      ...this.messages.filter((m) => m.user_id === userId && m.role === 'user'),
      ...this.usageEvents.filter((e) => e.user_id === userId),
    ].filter((row) => new Date(row.created_at).getTime() >= since);
    const oldestMs = inWindow.length
      ? Math.min(...inWindow.map((row) => new Date(row.created_at).getTime()))
      : null;
    return { used: inWindow.length, oldestMs };
  }

  async getUsageReset(userId) {
    const user = this.users.find((u) => u.id === userId);
    return { grantedMs: user?.usage_reset_granted_at || 0, usedMs: user?.usage_reset_used_at || 0 };
  }

  async setUsageReset(userId, { grantedIso, usedIso }) {
    const user = this.users.find((u) => u.id === userId);
    if (!user) return;
    if (grantedIso !== undefined) user.usage_reset_granted_at = new Date(grantedIso).getTime();
    if (usedIso !== undefined) user.usage_reset_used_at = new Date(usedIso).getTime();
  }

  async createSkill(skill) {
    const row = { created_at: new Date().toISOString(), ...skill };
    this.skills.push(row);
    return row;
  }

  async listSkills(userId) {
    return this.skills.filter((s) => s.user_id === userId);
  }

  async getSkill(id) {
    return this.skills.find((s) => s.id === id) || null;
  }

  async deleteSkill(id) {
    this.skills = this.skills.filter((s) => s.id !== id);
  }

  async close() {}
}
