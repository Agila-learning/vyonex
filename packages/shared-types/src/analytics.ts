export interface UserAnalyticsDayPoint {
  date: string;
  impressions: number;
  views: number;
  likes: number;
  comments: number;
}

export interface UserAnalyticsTopVideo {
  id: string;
  title: string;
  category: string;
  originalLanguage: string;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  impressionsCount: number;
  completionRate: number;
}

export interface UserAnalyticsLanguageStat {
  language: string;
  videoCount: number;
  viewsCount: number;
}

export interface UserAnalyticsCategoryStat {
  category: string;
  videoCount: number;
  viewsCount: number;
  engagementCount: number;
}

export interface UserAnalyticsOverviewResponse {
  periodDays: number;
  totals: {
    publishedVideos: number;
    totalStories: number;
    storyViews: number;
    storyLikes: number;
    impressions: number;
    qualifiedViews: number;
    likes: number;
    comments: number;
    shares: number;
    saves: number;
    engagementRatePercent: number;
    avgWatchDurationSeconds: number;
    followersCount: number;
    leadsReceived: number;
    projectsPublished: number;
    sponsorshipsCompleted: number;
    rewardPointsAvailable: number;
    rewardPointsLifetime: number;
  };
  dailyTrend: UserAnalyticsDayPoint[];
  topVideos: UserAnalyticsTopVideo[];
  languageBreakdown: UserAnalyticsLanguageStat[];
  categoryBreakdown: UserAnalyticsCategoryStat[];
}
