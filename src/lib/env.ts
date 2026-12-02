import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_DRIVER: z.enum(["auto", "neon-http", "pg"]).default("auto"),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_PRIMARY_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  GEMINI_FALLBACK_MODEL: z.string().min(1).default("gemini-3.1-flash-lite"),
  HEALTHCHECK_TOKEN: z.string().min(1).optional(),
  IOC_HMAC_SECRET: z.string().min(1).optional(),
  OPS_ACCESS_CODE: z.string().min(1).optional(),
  OPS_SESSION_SECRET: z.string().min(1).optional(),
  OPS_LOGIN_WEBHOOK_URL: z.string().min(1).optional(),
  PARTNER_API_KEY: z.string().min(1).optional(),
  GEMINI_DAILY_CAP: z.coerce.number().int().positive().max(100_000).optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function normalizeOptionalEnvValue(
  value: string | undefined
): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Validates server environment variables with fail-closed enum enforcement.
 * Blank strings are normalized to undefined so defaults apply cleanly.
 */
export function getServerEnv(
  source: Record<string, string | undefined> = process.env
): ServerEnv {
  return serverEnvSchema.parse({
    DATABASE_URL: normalizeOptionalEnvValue(source.DATABASE_URL),
    DATABASE_DRIVER: normalizeOptionalEnvValue(source.DATABASE_DRIVER),
    GEMINI_API_KEY: normalizeOptionalEnvValue(source.GEMINI_API_KEY),
    GEMINI_PRIMARY_MODEL: normalizeOptionalEnvValue(source.GEMINI_PRIMARY_MODEL),
    GEMINI_FALLBACK_MODEL: normalizeOptionalEnvValue(source.GEMINI_FALLBACK_MODEL),
    HEALTHCHECK_TOKEN: normalizeOptionalEnvValue(source.HEALTHCHECK_TOKEN),
    IOC_HMAC_SECRET: normalizeOptionalEnvValue(source.IOC_HMAC_SECRET),
    OPS_ACCESS_CODE: normalizeOptionalEnvValue(source.OPS_ACCESS_CODE),
    OPS_SESSION_SECRET: normalizeOptionalEnvValue(source.OPS_SESSION_SECRET),
    OPS_LOGIN_WEBHOOK_URL: normalizeOptionalEnvValue(
      source.OPS_LOGIN_WEBHOOK_URL
    ),
    PARTNER_API_KEY: normalizeOptionalEnvValue(source.PARTNER_API_KEY),
    GEMINI_DAILY_CAP: normalizeOptionalEnvValue(source.GEMINI_DAILY_CAP),
    NODE_ENV: normalizeOptionalEnvValue(source.NODE_ENV),
  });
}
