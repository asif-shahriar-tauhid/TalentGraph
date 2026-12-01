export interface ISendNotificationPayload {
  userId: string;
  category: string;
  title: string;
  message: string;
  targetUrl?: string | null;
}

export interface INotificationFilterRequest {
  page?: string | number;
  limit?: string | number;
  isRead?: string;
  category?: string;
}
