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

export interface IPushSubscriptionInput {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  userAgent?: string;
}

export interface IMobilePushTokenInput {
  token: string;
  platform: "ANDROID" | "IOS";
  deviceId?: string;
}
