import { describe, expect, it } from 'vitest';
import {
  LANGUAGE_NAME_TO_TRANSLATION_CODE,
  TRANSLATION_LANGUAGE_CODES,
  toTranslationLanguageCode,
} from '@vyonex/shared-types';
import {
  createSubscriptionSchema,
  normalizeHttpUrlString,
  normalizedOptionalHttpUrlSchema,
  upsertBrandProfileSchema,
} from '@vyonex/validation';

describe('Stage 15 Unit Tests — Validation, URL Normalization & Language Mapping', () => {
  it('normalizes bare domain inputs like www.forgeindiaconnect.com to HTTPS while rejecting unsafe schemes', () => {
    expect(normalizeHttpUrlString('www.forgeindiaconnect.com')).toBe(
      'https://www.forgeindiaconnect.com',
    );
    expect(normalizeHttpUrlString('forgeindiaconnect.com/brands')).toBe(
      'https://forgeindiaconnect.com/brands',
    );
    expect(normalizeHttpUrlString('https://forgeindiaconnect.com')).toBe(
      'https://forgeindiaconnect.com',
    );
    expect(normalizeHttpUrlString('javascript:alert(1)')).toBe('javascript:alert(1)');
    expect(normalizeHttpUrlString('ftp://example.com')).toBe('ftp://example.com');

    const parsedValid = normalizedOptionalHttpUrlSchema().safeParse('www.forgeindiaconnect.com');
    expect(parsedValid.success).toBe(true);
    if (parsedValid.success) {
      expect(parsedValid.data).toBe('https://www.forgeindiaconnect.com');
    }

    const parsedEmpty = normalizedOptionalHttpUrlSchema().safeParse('   ');
    expect(parsedEmpty.success).toBe(true);
    if (parsedEmpty.success) {
      expect(parsedEmpty.data).toBe('');
    }

    expect(normalizedOptionalHttpUrlSchema().safeParse('javascript:alert(1)').success).toBe(false);
    expect(normalizedOptionalHttpUrlSchema().safeParse('ftp://example.com').success).toBe(false);
    expect(normalizedOptionalHttpUrlSchema().safeParse('not a valid url').success).toBe(false);
  });

  it('validates upsertBrandProfileSchema with bare www domain, empty optional fields, and toggle', () => {
    const parsed = upsertBrandProfileSchema.safeParse({
      companyName: 'AGILA',
      industry: 'Forge india connect',
      description: '',
      website: 'www.forgeindiaconnect.com',
      requestVerification: true,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.companyName).toBe('AGILA');
      expect(parsed.data.website).toBe('https://www.forgeindiaconnect.com');
      expect(parsed.data.description).toBe('');
      expect(parsed.data.requestVerification).toBe(true);
    }

    const badBrand = upsertBrandProfileSchema.safeParse({
      companyName: 'A',
      website: 'www.forgeindiaconnect.com',
    });
    expect(badBrand.success).toBe(false);
  });

  it('accepts replacePendingCheckout on createSubscriptionSchema only when consentAccepted is true', () => {
    expect(
      createSubscriptionSchema.safeParse({
        planCode: 'PREMIUM_MONTHLY',
        preferredPaymentMethod: 'UPI_AUTOPAY',
        replacePendingCheckout: true,
        consentAccepted: true,
      }).success,
    ).toBe(true);

    expect(
      createSubscriptionSchema.safeParse({
        planCode: 'PREMIUM_MONTHLY',
        replacePendingCheckout: true,
        consentAccepted: false,
      }).success,
    ).toBe(false);
  });

  it('maps supported VYONEX languages accurately to ISO codes', () => {
    expect(TRANSLATION_LANGUAGE_CODES).toContain('TA');
    expect(LANGUAGE_NAME_TO_TRANSLATION_CODE.tamil).toBe('TA');
    expect(toTranslationLanguageCode('Tamil', 'EN')).toBe('TA');
    expect(toTranslationLanguageCode('English', 'TA')).toBe('EN');
    expect(toTranslationLanguageCode('ta', 'EN')).toBe('TA');
    expect(toTranslationLanguageCode('Hindi', 'EN')).toBe('HI');
    expect(toTranslationLanguageCode('Malayalam', 'EN')).toBe('ML');
  });
});
