import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeNotificationTag,
  resolveDesktopAlertStatus,
  sanitizeNotificationTargetUrl,
  urlBase64ToUint8Array,
} from "../browserNotificationUtils.ts";

describe("sanitizeNotificationTargetUrl", () => {
  it("allows relative paths starting with a single slash", () => {
    assert.equal(
      sanitizeNotificationTargetUrl("/candidate/applications"),
      "/candidate/applications",
    );
    assert.equal(
      sanitizeNotificationTargetUrl("  /jobs/123?tab=details  "),
      "/jobs/123?tab=details",
    );
  });

  it("rejects protocol-relative and dangerous URLs", () => {
    assert.equal(sanitizeNotificationTargetUrl("//evil.example/path"), "/");
    assert.equal(sanitizeNotificationTargetUrl("javascript:alert(1)"), "/");
    assert.equal(sanitizeNotificationTargetUrl("data:text/html,hi"), "/");
    assert.equal(sanitizeNotificationTargetUrl(""), "/");
    assert.equal(sanitizeNotificationTargetUrl(null), "/");
  });

  it("allows valid http/https absolute URLs", () => {
    assert.equal(
      sanitizeNotificationTargetUrl("https://talentgraph.app/jobs"),
      "https://talentgraph.app/jobs",
    );
    assert.equal(
      sanitizeNotificationTargetUrl("http://localhost:3000/candidate/notifications"),
      "http://localhost:3000/candidate/notifications",
    );
  });
});

describe("resolveDesktopAlertStatus", () => {
  it("resolves all supported/permission/subscription states", () => {
    assert.equal(
      resolveDesktopAlertStatus({
        notificationSupported: false,
        permission: "granted",
        prefEnabled: true,
        hasActivePushSubscription: true,
      }),
      "unsupported",
    );
    assert.equal(
      resolveDesktopAlertStatus({
        notificationSupported: true,
        permission: "denied",
        prefEnabled: true,
        hasActivePushSubscription: false,
      }),
      "denied",
    );
    assert.equal(
      resolveDesktopAlertStatus({
        notificationSupported: true,
        permission: "default",
        prefEnabled: false,
        hasActivePushSubscription: false,
      }),
      "disabled",
    );
    assert.equal(
      resolveDesktopAlertStatus({
        notificationSupported: true,
        permission: "granted",
        prefEnabled: false,
        hasActivePushSubscription: true,
      }),
      "disabled",
    );
    assert.equal(
      resolveDesktopAlertStatus({
        notificationSupported: true,
        permission: "granted",
        prefEnabled: true,
        hasActivePushSubscription: false,
      }),
      "tab-only",
    );
    assert.equal(
      resolveDesktopAlertStatus({
        notificationSupported: true,
        permission: "granted",
        prefEnabled: true,
        hasActivePushSubscription: true,
      }),
      "background",
    );
  });
});

describe("urlBase64ToUint8Array and computeNotificationTag", () => {
  it("decodes unpadded URL-safe base64 VAPID keys", () => {
    // "hello?" in base64url is "aGVsbG8_"
    const bytes = urlBase64ToUint8Array("aGVsbG8_");
    assert.equal(Buffer.from(bytes).toString("utf8"), "hello?");
  });

  it("computes deterministic dedupe tags", () => {
    assert.equal(
      computeNotificationTag({
        id: "n-123",
        category: "INFO",
        createdAt: "2026-12-26T00:00:00Z",
      }),
      "n-123",
    );
    assert.equal(
      computeNotificationTag({
        id: null,
        category: "APPLICATION",
        createdAt: "2026-12-26T00:00:00Z",
      }),
      "APPLICATION:2026-12-26T00:00:00Z",
    );
  });
});
