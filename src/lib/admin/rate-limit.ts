import "server-only";
import { getServiceClient } from "@/lib/supabase/service";

/**
 * Rate limits for the admin side, counted in the database (public.rate_limit_hit), because a
 * serverless function keeps nothing in memory between requests. Each limit is a number of hits
 * per key in a window that starts at the first hit.
 */
export const LIMITS = {
  /** Password attempts from one network. */
  loginPerIp: { max: 10, windowSeconds: 15 * 60 },
  /** Password attempts for one email address, from anywhere. */
  loginPerEmail: { max: 10, windowSeconds: 60 * 60 },
  /** Sign-in codes emailed for one account. */
  codeSendsPerUser: { max: 5, windowSeconds: 15 * 60 },
  codeSendsPerUserDaily: { max: 20, windowSeconds: 24 * 60 * 60 },
  /** Codes typed in for one account (each code also allows only 5 tries). */
  codeChecksPerUser: { max: 10, windowSeconds: 15 * 60 },
  /** Data codes (lists, exports) emailed for one account, and data codes typed in. */
  dataCodeSendsPerUser: { max: 5, windowSeconds: 15 * 60 },
  dataCodeSendsPerUserDaily: { max: 30, windowSeconds: 24 * 60 * 60 },
  dataCodeChecksPerUser: { max: 10, windowSeconds: 15 * 60 },
  /** Campaign sends started by one admin. */
  campaignSendsPerUser: { max: 10, windowSeconds: 60 * 60 },
  /** Test emails of a template. */
  testEmailsPerUser: { max: 10, windowSeconds: 60 * 60 },
  /** Emails sent from a buyer's page. */
  buyerEmailsPerUser: { max: 30, windowSeconds: 60 * 60 },
  /** Replies sent from Admin > Inbox. */
  inboxRepliesPerUser: { max: 30, windowSeconds: 60 * 60 },
} as const;

export type Limit = { max: number; windowSeconds: number };

/**
 * Counts one hit for `key` and says whether it is allowed. When the count cannot be made (the
 * database is down, say) it allows the hit and logs the error: the limits are a second line of
 * defence, and failing closed here would lock the admin out of their own panel.
 */
export async function hitRateLimit(key: string, limit: Limit): Promise<boolean> {
  try {
    const { data, error } = await getServiceClient().rpc("rate_limit_hit", {
      p_key: key,
      p_max: limit.max,
      p_window_seconds: limit.windowSeconds,
    });
    if (error) throw new Error(error.message);
    return data !== false;
  } catch (error) {
    console.error(`Could not check the rate limit for ${key.split(":")[0]}`, error);
    return true;
  }
}

/** Checks every limit (all are counted) and says whether all of them allow the hit. */
export async function hitRateLimits(checks: ReadonlyArray<readonly [string, Limit]>): Promise<boolean> {
  const results = await Promise.all(checks.map(([key, limit]) => hitRateLimit(key, limit)));
  return results.every(Boolean);
}

export const RATE_LIMITED_MESSAGE = "Too many tries in a short time. Please wait a few minutes and try again.";
