export type Role = 'user' | 'admin';

export interface SessionUser {
  id: string;
  username: string;
  role: Role;
  display_name?: string;
  avatar?: string;
}

export interface User {
  id: string;
  username: string;
  email?: string | null;
  role: Role;
  display_name?: string;
  avatar?: string;
  created_at?: string;
}

export interface Attachment {
  name?: string;
  type?: string;
  dataUrl: string;
}

export interface Token {
  id: string;
  name: string;
  user_id?: string;
  created_at?: string;
}

export interface MintedToken {
  id: string;
  user_id: string;
  token: string;
  name: string;
}

export interface Chat {
  id: string;
  user_id: string;
  title: string;
  created_at?: string;
}

export interface Message {
  id: string;
  chat_id?: string;
  user_id?: string;
  role: 'user' | 'assistant' | 'tool' | 'system';
  content: string;
  attachments?: Attachment[] | string | null;
  created_at?: string;
}

export interface McpAuth {
  type: 'none' | 'api_key';
  header?: string;
  hasValue?: boolean;
}

export interface McpServer {
  id: string;
  name: string;
  url: string;
  status: string;
  created_at?: string;
  auth?: McpAuth;
}

export interface McpProbe {
  status: string;
  preview: string;
}

export interface SkillFile {
  path: string;
  size: number;
}

export interface Skill {
  id: string;
  name: string;
  description: string;
  content: string;
  files: SkillFile[];
  created_at?: string;
}

export interface UsageWindow {
  used: number;
  limit: number;
  remaining: number;
  resetAt: string | number;
}

export interface UsageReset {
  title: string;
  available: boolean;
  used: boolean;
  usedAt: string | null;
  expiresAt: string;
}

export interface Usage {
  fiveHour: UsageWindow;
  weekly: UsageWindow;
  reset?: UsageReset;
}
