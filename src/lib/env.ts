import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1).optional(),
  DATABASE_DRIVER: z.enum(["auto", "neon-http", "pg"]).default("auto"),
  GEMINI_API_KEY: z.string().min(1).optional(),
  HEALTHCHECK_TOKEN: z.string().min(1).optional(),
  IOC_HMAC_SECRET: z.string().min(1).optional(),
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
    HEALTHCHECK_TOKEN: normalizeOptionalEnvValue(source.HEALTHCHECK_TOKEN),
    IOC_HMAC_SECRET: normalizeOptionalEnvValue(source.IOC_HMAC_SECRET),
    NODE_ENV: normalizeOptionalEnvValue(source.NODE_ENV),
  });
}
