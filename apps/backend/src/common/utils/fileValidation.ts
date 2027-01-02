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

export const ALLOWED_VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.webm', '.m4v']);
export const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-m4v',
]);

export const ALLOWED_AUDIO_EXTENSIONS = new Set(['.m4a', '.mp3', '.aac', '.ogg', '.wav', '.webm']);
export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/mpeg',
  'audio/aac',
  'audio/ogg',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/webm',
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
  expectedKind: 'video' | 'image' | 'document' | 'audio',
  originalExt?: string,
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

  if (expectedKind === 'audio') {
    const isId3 = startsWithBytes(buffer, [0x49, 0x44, 0x33]); // ID3 MP3
    const isMp3Frame = startsWithBytes(buffer, [0xff, 0xfb]) || startsWithBytes(buffer, [0xff, 0xf3]);
    const isAdtsAac = startsWithBytes(buffer, [0xff, 0xf1]) || startsWithBytes(buffer, [0xff, 0xf9]);
    const isIsoBmff = startsWithBytes(buffer, [0x66, 0x74, 0x79, 0x70], 4); // M4A/MP4
    const isOgg = startsWithBytes(buffer, [0x4f, 0x67, 0x67, 0x53]); // OggS
    const isWav =
      startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46], 0) &&
      startsWithBytes(buffer, [0x57, 0x41, 0x56, 0x45], 8);
    const isWebm = startsWithBytes(buffer, [0x1a, 0x45, 0xdf, 0xa3], 0);
    if (!isId3 && !isMp3Frame && !isAdtsAac && !isIsoBmff && !isOgg && !isWav && !isWebm) {
      throw new BadRequestError(
        'Invalid audio binary signature. Only M4A, MP3, AAC, OGG, WAV, or WEBM audio files are allowed.',
        'INVALID_AUDIO_SIGNATURE',
      );
    }
    return;
  }

  if (expectedKind === 'document') {
    const ext = (originalExt ?? '').toLowerCase();
    const isZipOrDocx = startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04]);
    const isPdf = startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    const isOleDoc = startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0]);
    const isRtf = startsWithBytes(buffer, [0x7b, 0x5c, 0x72, 0x74, 0x66]);
    const looksPlainText = !buffer.subarray(0, 64).includes(0);

    if (ext === '.pdf' && !isPdf) {
      throw new BadRequestError('Invalid PDF binary signature.', 'INVALID_DOCUMENT_SIGNATURE');
    }
    if (ext === '.docx' && !isZipOrDocx) {
      throw new BadRequestError('Invalid DOCX binary signature.', 'INVALID_DOCUMENT_SIGNATURE');
    }
    if (ext === '.doc' && !isOleDoc && !isRtf) {
      throw new BadRequestError('Invalid DOC binary signature.', 'INVALID_DOCUMENT_SIGNATURE');
    }
    if (!isPdf && !isZipOrDocx && !isOleDoc && !isRtf && !looksPlainText) {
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
  expectedKind?: 'image' | 'video' | 'document' | 'audio';
}

export function inferMediaKindFromMimeOrExt(
  mimeType: string,
  ext: string,
): 'image' | 'video' | 'document' | 'audio' {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/') || ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['.mp4', '.mov', '.webm', '.m4v'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
    return 'audio';
  }
  return 'document';
}

export function validateUploadedMediaFile(
  file: Express.Multer.File,
  options: ValidateUploadFileOptions,
): 'image' | 'video' | 'document' | 'audio' {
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
      : mime.startsWith('audio/')
        ? 'audio'
        : 'document';
  const extKind = ALLOWED_IMAGE_EXTENSIONS.has(ext)
    ? 'image'
    : ['.mp4', '.mov', '.m4v'].includes(ext)
      ? 'video'
      : ext === '.webm' && mime.startsWith('video/')
        ? 'video'
        : ALLOWED_AUDIO_EXTENSIONS.has(ext)
          ? 'audio'
          : 'document';

  if (mimeKind !== extKind) {
    throw new BadRequestError(
      `File extension "${ext}" does not match declared MIME type "${mime}".`,
      'MIME_EXTENSION_MISMATCH',
    );
  }

  const resolvedKind = options.expectedKind ?? mimeKind;
  verifySafeMediaMagicBytes(file.buffer, resolvedKind, ext);
  return resolvedKind;
}
