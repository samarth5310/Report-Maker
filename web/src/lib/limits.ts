export function getUsageLimits() {
  return {
    freeCredits: Math.max(0, Number(process.env.FREE_CREDITS ?? 1)),
    previewsPerHour: Math.max(1, Number(process.env.RATE_LIMIT_PREVIEWS_PER_HOUR || 10)),
    maxReportsPerUser: Math.max(1, Number(process.env.MAX_REPORTS_PER_USER || 20)),
    maxImagesPerReport: Math.max(1, Number(process.env.MAX_IMAGES_PER_REPORT || 40)),
    maxUploadBytes: Math.max(1024, Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024)),
    maxImageDimensionPx: Math.max(256, Number(process.env.MAX_IMAGE_DIMENSION_PX || 6000)),
    maxImagePixels: Math.max(100000, Number(process.env.MAX_IMAGE_PIXELS || 25_000_000)),
    requireEmailVerifiedForExport: process.env.REQUIRE_EMAIL_VERIFIED_FOR_EXPORT === 'true',
    ipRateWindowMs: Math.max(1000, Number(process.env.IP_RATE_LIMIT_WINDOW_MS || 60_000)),
    ipRenderRateMax: Math.max(1, Number(process.env.IP_RENDER_RATE_MAX || 25)),
    ipUploadRateMax: Math.max(1, Number(process.env.IP_UPLOAD_RATE_MAX || 40)),
    ipFeedbackRateMax: Math.max(1, Number(process.env.IP_FEEDBACK_RATE_MAX || 10)),
    couponAttemptsPerUserPerHour: Math.max(1, Number(process.env.COUPON_ATTEMPTS_PER_USER_HOUR || 10)),
    couponAttemptsPerIpPerHour: Math.max(1, Number(process.env.COUPON_ATTEMPTS_PER_IP_HOUR || 20)),
    couponIpWindowMs: Math.max(60_000, Number(process.env.COUPON_IP_WINDOW_MS || 3_600_000)),
  };
}

/**
 * Normalizes RENDER_SERVICE_URL so both full URLs (`https://...`) and Render
 * `fromService.property: hostport` values (`vtu-report-render:4000`) work safely.
 */
export function resolveRenderServiceBaseUrl(): string {
  const raw = (process.env.RENDER_SERVICE_URL || 'http://127.0.0.1:4000')
    .trim()
    .replace(/\/$/, '');
  return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
}
