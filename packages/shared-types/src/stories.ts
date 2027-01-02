import { VideoCategory } from './phase2';

export const STORY_MEDIA_TYPES = ['IMAGE', 'VIDEO'] as const;
export type StoryMediaType = (typeof STORY_MEDIA_TYPES)[number];

export const STORY_PRIVACIES = ['PUBLIC', 'FOLLOWERS'] as const;
export type StoryPrivacy = (typeof STORY_PRIVACIES)[number];

export const STORY_STATUSES = ['ACTIVE', 'EXPIRED', 'HIDDEN_BY_ADMIN', 'DELETED'] as const;
export type StoryStatus = (typeof STORY_STATUSES)[number];

export interface StoryCreatorSummary {
  userId: string;
  username: string;
  fullName: string;
  avatarUrl?: string;
  isVerified: boolean;
  activeRole: string;
}

export interface StoryItem {
  id: string;
  creatorId: string;
  creator?: StoryCreatorSummary;
  mediaType: StoryMediaType;
  mediaUrl: string;
  thumbnailUrl?: string;
  caption?: string;
  category?: VideoCategory;
  originalLanguage?: string;
  linkUrl?: string;
  privacy: StoryPrivacy;
  status: StoryStatus;
  viewsCount: number;
  likesCount: number;
  hasViewed: boolean;
  isLiked: boolean;
  isHighlightArchived: boolean;
  moderationReason?: string;
  expiresAt: string;
  createdAt: string;
}

export interface StoryFeedGroup {
  creator: StoryCreatorSummary;
  hasUnseen: boolean;
  latestCreatedAt: string;
  stories: StoryItem[];
}

export interface StoryViewerItem {
  viewerId: string;
  fullName: string;
  username?: string;
  avatarUrl?: string;
  isVerified: boolean;
  liked: boolean;
  viewedAt: string;
}

export interface StoryHighlightItem {
  id: string;
  ownerId: string;
  title: string;
  coverUrl?: string;
  storyIds: string[];
  stories: StoryItem[];
  sortOrder: number;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
}
