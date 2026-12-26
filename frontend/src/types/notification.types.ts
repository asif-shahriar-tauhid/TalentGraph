export interface NotificationFilter {
  page?: number;
  limit?: number;
  isRead?: "true" | "false";
  category?: string;
}

export interface UnreadCountResponse {
  unreadCount: number;
}

export interface MarkAllReadResponse {
  updatedCount?: number;
  count?: number;
}

export interface VapidPublicKeyResponse {
  publicKey: string | null;
  enabled: boolean;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
}

export interface EmailPreferencesResponse {
  jobRecommendationEmailsEnabled: boolean;
  lastJobDigestSentAt: string | null;
}
