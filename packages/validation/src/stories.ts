import { z } from 'zod';
import {
  STORY_MEDIA_TYPES,
  STORY_PRIVACIES,
  VIDEO_CATEGORIES,
} from '@vyonex/shared-types';
import { normalizedOptionalHttpUrlSchema } from './url';

const objectIdRegex = /^[a-f\d]{24}$/i;

export const createStorySchema = z.object({
  mediaType: z.enum(STORY_MEDIA_TYPES).default('IMAGE'),
  storageKey: z.string().trim().min(5).max(300).optional(),
  storageProvider: z.enum(['local', 's3', 'cloudinary']).optional(),
  mediaUrl: normalizedOptionalHttpUrlSchema('Enter a valid story media URL'),
  thumbnailUrl: normalizedOptionalHttpUrlSchema('Enter a valid thumbnail URL'),
  caption: z.string().trim().max(280).optional(),
  category: z.enum(VIDEO_CATEGORIES).optional(),
  originalLanguage: z.string().trim().min(2).max(40).optional(),
  linkUrl: normalizedOptionalHttpUrlSchema('Enter a valid reference link URL'),
  privacy: z.enum(STORY_PRIVACIES).default('PUBLIC'),
});

export const createStoryHighlightSchema = z.object({
  title: z.string().trim().min(1, 'Highlight title is required').max(40),
  coverUrl: normalizedOptionalHttpUrlSchema('Enter a valid cover image URL'),
  storyIds: z
    .array(z.string().regex(objectIdRegex, 'Valid story ID required'))
    .min(1, 'Select at least one story')
    .max(30),
  isVisible: z.boolean().default(true),
});

export const updateStoryHighlightSchema = z.object({
  title: z.string().trim().min(1).max(40).optional(),
  coverUrl: normalizedOptionalHttpUrlSchema('Enter a valid cover image URL'),
  storyIds: z
    .array(z.string().regex(objectIdRegex, 'Valid story ID required'))
    .min(1)
    .max(30)
    .optional(),
  isVisible: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(100).optional(),
});

export const moderateStorySchema = z.object({
  status: z.enum(['ACTIVE', 'HIDDEN_BY_ADMIN']),
  reason: z.string().trim().min(3, 'Moderation reason required').max(500),
});
