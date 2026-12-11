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
