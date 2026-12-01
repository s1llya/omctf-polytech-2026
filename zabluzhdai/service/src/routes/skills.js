import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { unzipSync } from 'fflate';
import { requireAuth } from '../middleware/auth.js';
import { isUuid } from '../lib/validate.js';

const MAX_BASE64 = 6_000_000; 
const MAX_UNZIPPED = 16 * 1024 * 1024;

const uploadSchema = z.object({
  filename: z.string().min(1).max(256).default('SKILL.md'),
  dataBase64: z.string().min(1).max(MAX_BASE64),
});

function parseFrontmatter(text) {
  const meta = { name: null, description: null };
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return meta;
  for (const line of match[1].split(/\r?\n/)) {
    const kv = line.match(/^(name|description)\s*:\s*(.+)$/);
    if (kv) meta[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '').slice(0, 200);
  }
  return meta;
}

function safeFiles(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function fromZip(buffer) {
  let entries;
  let total = 0;
  let oversized = false;
  try {
    entries = unzipSync(new Uint8Array(buffer), {
      filter: (file) => {
        total += file.originalSize || 0;
        if (total > MAX_UNZIPPED) {
          oversized = true;
          return false;
        }
        return true;
      },
    });
  } catch {
    return { error: 'bad_zip' };
  }
  if (oversized) return { error: 'archive_too_large' };
  const names = Object.keys(entries);
  const skillPath = names
    .filter((name) => name.split('/').pop() === 'SKILL.md')
    .sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (!skillPath) return { error: 'skill_md_missing' };
  const content = Buffer.from(entries[skillPath]).toString('utf8');
  const files = names
    .filter((name) => !name.endsWith('/'))
    .map((name) => ({ path: name, size: entries[name].length }));
  const meta = parseFrontmatter(content);
  const folder = skillPath.includes('/') ? skillPath.split('/')[0] : null;
  return { content, files, name: meta.name || folder || 'skill', description: meta.description || '' };
}

export function createSkillsRouter({ store }) {
  const router = Router();

  router.get('/skills', requireAuth(), async (req, res) => {
    const skills = await store.listSkills(req.user.id);
    res.json({
      skills: skills.map((skill) => ({ ...skill, files: safeFiles(skill.files) })),
    });
  });

  router.post('/skills', requireAuth(), async (req, res) => {
    const parsed = uploadSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'invalid_input' });

    const buffer = Buffer.from(parsed.data.dataBase64, 'base64');
    if (!buffer.length) return res.status(400).json({ error: 'invalid_input' });

    const isZip =
      parsed.data.filename.toLowerCase().endsWith('.zip') ||
      (buffer[0] === 0x50 && buffer[1] === 0x4b);

    let skill;
    if (isZip) {
      const extracted = fromZip(buffer);
      if (extracted.error) return res.status(400).json({ error: extracted.error });
      skill = {
        id: randomUUID(),
        user_id: req.user.id,
        name: extracted.name.slice(0, 120),
        description: extracted.description.slice(0, 400),
        content: extracted.content,
        files: JSON.stringify(extracted.files),
      };
    } else {
      const content = buffer.toString('utf8');
      if (!/^---/.test(content)) return res.status(400).json({ error: 'not_a_skill' });
      const meta = parseFrontmatter(content);
      const files = [{ path: parsed.data.filename, size: buffer.length }];
      skill = {
        id: randomUUID(),
        user_id: req.user.id,
        name: (meta.name || parsed.data.filename.replace(/\.md$/i, '')).slice(0, 120),
        description: (meta.description || '').slice(0, 400),
        content,
        files: JSON.stringify(files),
      };
    }

    await store.createSkill(skill);
    res.status(201).json({ skill: { ...skill, files: safeFiles(skill.files) } });
  });

  router.delete('/skills/:id', requireAuth(), async (req, res) => {
    if (!isUuid(req.params.id)) return res.status(404).json({ error: 'skill_not_found' });
    const skill = await store.getSkill(req.params.id);
    if (!skill || skill.user_id !== req.user.id) {
      return res.status(404).json({ error: 'skill_not_found' });
    }
    await store.deleteSkill(skill.id);
    res.json({ ok: true });
  });

  return router;
}
