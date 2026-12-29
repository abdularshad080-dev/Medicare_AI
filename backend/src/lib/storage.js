import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile as fsReadFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../config/env.js';
import { httpError } from './httpError.js';

const ROOT = path.resolve(env.UPLOAD_DIR);

export const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/plain',
]);

// Verify actual file content (magic bytes), never trust extension or header alone.
export function detectMimeType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  // JPEG: FF D8 FF
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PDF: %PDF-
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  // Plain text: allow printable UTF-8 with no NUL bytes (for pasted/demo prescriptions)
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  if (!sample.includes(0)) {
    const text = sample.toString('utf8');
    if (!text.includes('\ufffd')) return 'text/plain';
  }
  return null;
}

const EXT_BY_MIME = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'text/plain': '.txt',
};

function resolveKey(fileKey) {
  if (!/^[a-z0-9_-]+\.(pdf|png|jpg|txt)$/i.test(fileKey)) {
    throw httpError(400, 'Invalid file key');
  }
  const full = path.resolve(ROOT, fileKey);
  if (!full.startsWith(ROOT + path.sep)) {
    throw httpError(400, 'Invalid file path');
  }
  return full;
}

export async function savePrivateFile(buffer, declaredMime) {
  const detected = detectMimeType(buffer);
  if (!detected || !ALLOWED_MIME_TYPES.has(detected)) {
    throw httpError(400, 'Unsupported file type. Upload a PNG, JPEG, PDF, or text file.');
  }
  if (declaredMime && declaredMime !== 'application/octet-stream' && declaredMime !== detected) {
    // Allow image/jpg alias
    if (!(declaredMime === 'image/jpg' && detected === 'image/jpeg')) {
      throw httpError(400, 'File content does not match the declared file type');
    }
  }
  await mkdir(ROOT, { recursive: true });
  const fileKey = `${randomBytes(16).toString('hex')}${EXT_BY_MIME[detected]}`;
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  await writeFile(resolveKey(fileKey), buffer);
  return { fileKey, mimeType: detected, sizeBytes: buffer.length, sha256 };
}

export async function readPrivateFile(fileKey) {
  try {
    return await fsReadFile(resolveKey(fileKey));
  } catch (error) {
    if (error.code === 'ENOENT') throw httpError(404, 'Stored file not found');
    throw error;
  }
}

export async function deletePrivateFile(fileKey) {
  try {
    await unlink(resolveKey(fileKey));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
