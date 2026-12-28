// Must be the first import of every test file: config validates env at import time.
process.env.NODE_ENV ??= "test";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.JWT_ACCESS_SECRET ??= "test_access_secret_0123456789abcdef";
process.env.JWT_REFRESH_SECRET ??= "test_refresh_secret_0123456789abcdef";
process.env.VAPID_PUBLIC_KEY ??= "";
process.env.VAPID_PRIVATE_KEY ??= "";
process.env.FIREBASE_SERVICE_ACCOUNT_JSON ??= "";
process.env.FIREBASE_PROJECT_ID ??= "";
process.env.FIREBASE_CLIENT_EMAIL ??= "";
process.env.FIREBASE_PRIVATE_KEY ??= "";
process.env.EMAIL_NOTIFICATIONS_ENABLED ??= "false";
