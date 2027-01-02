import { afterEach, describe, expect, it } from 'vitest';
import {
  recommendationDismissSchema,
  recommendationSectionQuerySchema,
  upsertProfessionalProfileSchema,
} from '@vyonex/validation';
import {
  appendLocalMediaTokenIfNeeded,
  signLocalMediaToken,
  verifyLocalMediaToken,
} from '../src/common/storage/mediaAccessToken';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_MIME_TYPES,
  validateUploadedMediaFile,
  verifySafeMediaMagicBytes,
} from '../src/common/utils/fileValidation';

function fakeMulterFile(params: {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
  size?: number;
}): Express.Multer.File {
  return {
    fieldname: 'file',
    originalname: params.originalname,
    encoding: '7bit',
    mimetype: params.mimetype,
    buffer: params.buffer,
    size: params.size ?? params.buffer.length,
    stream: null as never,
    destination: '',
    filename: params.originalname,
    path: '',
  };
}

describe('Stage 17D Completion Unit Verification', () => {
  const originalEnforce = process.env.ENFORCE_MAGIC_BYTES_IN_TEST;

  afterEach(() => {
    if (originalEnforce === undefined) {
      delete process.env.ENFORCE_MAGIC_BYTES_IN_TEST;
    } else {
      process.env.ENFORCE_MAGIC_BYTES_IN_TEST = originalEnforce;
    }
  });

  describe('Resume & Voice Magic-Byte and Size Validation', () => {
    it('accepts authentic PDF/DOCX/DOC signatures and blocks spoofed, oversized, or executable uploads', () => {
      process.env.ENFORCE_MAGIC_BYTES_IN_TEST = 'true';

      const validPdf = fakeMulterFile({
        originalname: 'candidate-cv.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n%%EOF\n', 'utf8'),
      });
      expect(
        validateUploadedMediaFile(validPdf, {
          allowedExtensions: ALLOWED_DOCUMENT_EXTENSIONS,
          allowedMimeTypes: ALLOWED_DOCUMENT_MIME_TYPES,
          maxSizeBytes: 5 * 1024 * 1024,
          expectedKind: 'document',
        }),
      ).toBe('document');

      const validDocx = fakeMulterFile({
        originalname: 'resume.docx',
        mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        buffer: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
      });
      expect(
        validateUploadedMediaFile(validDocx, {
          allowedExtensions: ALLOWED_DOCUMENT_EXTENSIONS,
          allowedMimeTypes: ALLOWED_DOCUMENT_MIME_TYPES,
          maxSizeBytes: 5 * 1024 * 1024,
          expectedKind: 'document',
        }),
      ).toBe('document');

      const spoofedPdf = fakeMulterFile({
        originalname: 'fake.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('Plain text masquerading as PDF', 'utf8'),
      });
      expect(() =>
        validateUploadedMediaFile(spoofedPdf, {
          allowedExtensions: ALLOWED_DOCUMENT_EXTENSIONS,
          allowedMimeTypes: ALLOWED_DOCUMENT_MIME_TYPES,
          maxSizeBytes: 5 * 1024 * 1024,
          expectedKind: 'document',
        }),
      ).toThrow(/Invalid PDF binary signature/i);

      const oversizedPdf = fakeMulterFile({
        originalname: 'huge.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\n', 'utf8'),
        size: 5 * 1024 * 1024 + 10,
      });
      expect(() =>
        validateUploadedMediaFile(oversizedPdf, {
          allowedExtensions: ALLOWED_DOCUMENT_EXTENSIONS,
          allowedMimeTypes: ALLOWED_DOCUMENT_MIME_TYPES,
          maxSizeBytes: 5 * 1024 * 1024,
          expectedKind: 'document',
        }),
      ).toThrow(/5 MB/i);

      expect(() =>
        verifySafeMediaMagicBytes(Buffer.from([0x4d, 0x5a, 0x90, 0x00]), 'audio', '.m4a'),
      ).toThrow(/Blocked dangerous file header/i);

      expect(() =>
        verifySafeMediaMagicBytes(
          Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41]),
          'audio',
          '.m4a',
        ),
      ).not.toThrow();
    });
  });

  describe('Signed Private Media Token Lifecycle', () => {
    it('enforces expiry, key binding, signature integrity, and issued-at metadata', () => {
      const tok = signLocalMediaToken({
        key: 'job-resumes/sample.pdf',
        uid: 'user_123',
        scope: 'USER',
        expiresInSeconds: 900,
      });
      const ok = verifyLocalMediaToken(tok, 'job-resumes/sample.pdf');
      expect(ok.valid).toBe(true);
      expect(ok.payload?.uid).toBe('user_123');
      expect(typeof ok.payload?.iat).toBe('number');
      expect(ok.payload!.exp - ok.payload!.iat).toBe(900);

      const wrongKey = verifyLocalMediaToken(tok, 'job-resumes/other.pdf');
      expect(wrongKey.valid).toBe(false);
      expect(wrongKey.reason).toBe('INVALID_MEDIA_TOKEN');

      const expiredTok = signLocalMediaToken({
        key: 'messages/voice.m4a',
        uid: 'user_123',
        expiresInSeconds: -10,
      });
      const expRes = verifyLocalMediaToken(expiredTok, 'messages/voice.m4a');
      expect(expRes.valid).toBe(false);
      expect(expRes.reason).toBe('EXPIRED_MEDIA_TOKEN');

      const urlWithShortTtl = appendLocalMediaTokenIfNeeded(
        'https://api.example.com/api/v1/media/job-resumes/sample.pdf',
        'job-resumes/sample.pdf',
        { userId: 'user_123', scope: 'USER' },
        900,
      );
      expect(urlWithShortTtl).toContain('?token=');
    });
  });

  describe('Profile Privacy & Recommendation Schemas', () => {
    it('validates extended profile privacy settings and recommendation section/dismiss inputs', () => {
      const profOk = upsertProfessionalProfileSchema.safeParse({
        privacy: {
          profileVisibility: 'CONNECTIONS_ONLY',
          showEmail: false,
          showPhone: false,
          showPortfolio: false,
          showServices: true,
          showAvailability: false,
          showLocationDetails: false,
        },
      });
      expect(profOk.success).toBe(true);

      const secOk = recommendationSectionQuerySchema.safeParse({
        section: 'business_ideas',
        limit: 10,
      });
      expect(secOk.success).toBe(true);

      const badSec = recommendationSectionQuerySchema.safeParse({ section: 'unknown_section' });
      expect(badSec.success).toBe(false);

      const dismissOk = recommendationDismissSchema.safeParse({
        targetType: 'JOB',
        targetId: '65abcdef1234567890abcdef',
      });
      expect(dismissOk.success).toBe(true);
    });
  });
});
