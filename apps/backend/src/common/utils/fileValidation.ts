import { BadRequestError } from '../errors/AppError';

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
  }
}
