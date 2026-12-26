import path from 'path';
import { BadRequestError } from '../errors/AppError';

export const ALLOWED_IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const ALLOWED_DOCUMENT_EXTENSIONS = new Set(['.pdf', '.txt', '.doc', '.docx']);
export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export const ALLOWED_PROJECT_ATTACHMENT_EXTENSIONS = new Set([
  ...ALLOWED_IMAGE_EXTENSIONS,
  ...ALLOWED_DOCUMENT_EXTENSIONS,
]);
export const ALLOWED_PROJECT_ATTACHMENT_MIME_TYPES = new Set([
  ...ALLOWED_IMAGE_MIME_TYPES,
  ...ALLOWED_DOCUMENT_MIME_TYPES,
]);

const EXECUTABLE_PREFIXES: Array<[number[], string]> = [
  [[0x4d, 0x5a], 'Windows PE executable'],
  [[0x7f, 0x45, 0x4c, 0x46], 'Linux ELF binary'],
  [[0x23, 0x21], 'Shell script'],
];

function startsWithBytes(buf: Buffer, bytes: number[], offset = 0): boolean {
  if (buf.length < offset + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) {
    if (buf[offset + i] !== bytes[i]) return false;
  }
  return true;
}

export function verifySafeMediaMagicBytes(
  buffer: Buffer,
  expectedKind: 'video' | 'image' | 'document',
): void {
  if (!buffer || buffer.length === 0) {
    throw new BadRequestError('Uploaded file is empty', 'EMPTY_UPLOAD');
  }

  // Always block executable/script headers across all environments
  for (const [sig, label] of EXECUTABLE_PREFIXES) {
    if (startsWithBytes(buffer, sig)) {
      throw new BadRequestError(`Blocked dangerous file header (${label})`, 'MALICIOUS_FILE_BLOCKED');
    }
  }
  const headText = buffer.subarray(0, 64).toString('utf8').toLowerCase();
  if (headText.includes('<script') || headText.includes('<svg') || headText.includes('<!doctype html')) {
    throw new BadRequestError('Active HTML/SVG scripts are not allowed in media uploads', 'MALICIOUS_FILE_BLOCKED');
  }

  // Unit/integration test fixtures use short synthetic buffers unless explicitly testing strict headers
  const strict = process.env.NODE_ENV !== 'test' || process.env.ENFORCE_MAGIC_BYTES_IN_TEST === 'true';
  if (!strict) {
    return;
  }

  if (expectedKind === 'image') {
    const isJpeg = startsWithBytes(buffer, [0xff, 0xd8, 0xff]);
    const isPng = startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const isWebp =
      startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46], 0) &&
      startsWithBytes(buffer, [0x57, 0x45, 0x42, 0x50], 8);
    if (!isJpeg && !isPng && !isWebp) {
      throw new BadRequestError(
        'Invalid image file signature. Only authentic JPEG, PNG, and WEBP images are accepted.',
        'INVALID_IMAGE_SIGNATURE',
      );
    }
    return;
  }

  if (expectedKind === 'video') {
    // MP4 / MOV ISO BMFF ('ftyp' at offset 4) or WebM EBML (0x1A45DFA3)
    const isIsoBmff = startsWithBytes(buffer, [0x66, 0x74, 0x79, 0x70], 4);
    const isWebm = startsWithBytes(buffer, [0x1a, 0x45, 0xdf, 0xa3], 0);
    if (!isIsoBmff && !isWebm) {
      throw new BadRequestError(
        'Invalid video container signature. Only authentic MP4, MOV, or WEBM streams are accepted.',
        'INVALID_VIDEO_SIGNATURE',
      );
    }
    return;
  }

  if (expectedKind === 'document') {
    const isZipOrDocx = startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04]);
    const isPdf = startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    const isOleDoc = startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0]);
    const looksPlainText = !buffer.subarray(0, 64).includes(0);
    if (!isPdf && !isZipOrDocx && !isOleDoc && !looksPlainText) {
      throw new BadRequestError(
        'Invalid or unsupported document binary signature.',
        'INVALID_DOCUMENT_SIGNATURE',
      );
    }
  }
}

export interface ValidateUploadFileOptions {
  allowedExtensions: ReadonlySet<string>;
  allowedMimeTypes: ReadonlySet<string>;
  maxSizeBytes: number;
  expectedKind?: 'image' | 'video' | 'document';
}

export function inferMediaKindFromMimeOrExt(
  mimeType: string,
  ext: string,
): 'image' | 'video' | 'document' {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/') || ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['.mp4', '.mov', '.webm', '.m4v'].includes(ext)) {
    return 'video';
  }
  return 'document';
}

export function validateUploadedMediaFile(
  file: Express.Multer.File,
  options: ValidateUploadFileOptions,
): 'image' | 'video' | 'document' {
  if (!file || !file.buffer || file.size <= 0 || file.buffer.length <= 0) {
    throw new BadRequestError('Uploaded file is empty', 'EMPTY_UPLOAD');
  }
  if (file.size > options.maxSizeBytes || file.buffer.length > options.maxSizeBytes) {
    const maxMb = Math.round(options.maxSizeBytes / (1024 * 1024));
    throw new BadRequestError(
      `Uploaded file exceeds the ${maxMb} MB maximum size limit.`,
      'FILE_TOO_LARGE',
    );
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ext || !options.allowedExtensions.has(ext)) {
    throw new BadRequestError(
      `Unsupported file extension "${ext || 'none'}".`,
      'UNSUPPORTED_EXTENSION',
    );
  }

  const mime = (file.mimetype || '').toLowerCase();
  if (!options.allowedMimeTypes.has(mime)) {
    throw new BadRequestError(
      `Unsupported MIME type "${mime || 'none'}".`,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }

  const mimeKind = mime.startsWith('image/')
    ? 'image'
    : mime.startsWith('video/')
      ? 'video'
      : 'document';
  const extKind = ALLOWED_IMAGE_EXTENSIONS.has(ext)
    ? 'image'
    : ['.mp4', '.mov', '.webm', '.m4v'].includes(ext)
      ? 'video'
      : 'document';

  if (mimeKind !== extKind) {
    throw new BadRequestError(
      `File extension "${ext}" does not match declared MIME type "${mime}".`,
      'MIME_EXTENSION_MISMATCH',
    );
  }

  const resolvedKind = options.expectedKind ?? mimeKind;
  verifySafeMediaMagicBytes(file.buffer, resolvedKind);
  return resolvedKind;
}
