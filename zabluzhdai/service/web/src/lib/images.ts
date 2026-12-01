import type { Attachment, Message } from './types';

export const MAX_IMAGES = 4;
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export interface PickImagesResult {
  attachments: Attachment[];
  errors: string[];
}

export async function readImageFiles(files: File[], alreadyPicked: number): Promise<PickImagesResult> {
  const attachments: Attachment[] = [];
  const errors: string[] = [];
  let slots = Math.max(0, MAX_IMAGES - alreadyPicked);

  for (const file of files) {
    if (slots <= 0) {
      errors.push(`Можно прикрепить не больше ${MAX_IMAGES} изображений.`);
      break;
    }
    if (!file.type.startsWith('image/')) {
      errors.push(`«${file.name}» — не изображение.`);
      continue;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      errors.push(`«${file.name}» больше 4 МБ.`);
      continue;
    }
    try {
      const dataUrl = await readAsDataUrl(file);
      if (!dataUrl.startsWith('data:image/')) {
        errors.push(`«${file.name}» не удалось прочитать как изображение.`);
        continue;
      }
      attachments.push({ name: file.name, type: file.type, dataUrl });
      slots -= 1;
    } catch {
      errors.push(`«${file.name}» не удалось прочитать.`);
    }
  }

  return { attachments, errors };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  });
}

export function messageAttachments(message: Message): Attachment[] {
  const raw = message.attachments;
  if (!raw) return [];
  let value: unknown = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Attachment =>
      !!item &&
      typeof item === 'object' &&
      typeof (item as Attachment).dataUrl === 'string' &&
      (item as Attachment).dataUrl.startsWith('data:image/'),
  );
}
