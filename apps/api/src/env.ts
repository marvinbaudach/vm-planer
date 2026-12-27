import { z } from "zod";

const DEFAULT_PORT = 8787;
const DEFAULT_HOST = "127.0.0.1";
const MAX_PORT = 65535;
const MIN_TOKEN_LENGTH = 24;
// The token travels in `?k=`, where `+` would read as a space.
const TOKEN_CHARSET = /^[A-Za-z0-9._~-]+$/;
const TOKEN_CHARSET_MESSAGE =
  "Use only letters, digits and . _ ~ - (for example hex or base64url).";
const DEFAULT_MODEL = "claude-sonnet-5-5";
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_CACHE_DIR = ".cache/rules";
const DEFAULT_RATE_PER_IP_HOURLY = 20;
const DEFAULT_RATE_GLOBAL_DAILY = 200;

const flag = (fallback: "0" | "1") => z.enum(["0", "1"]).default(fallback);
const positiveInt = (fallback: number) =>
  z.coerce.number().int().min(1).default(fallback);

const EnvSchema = z
  .object({
    PORT: z.coerce.number().int().min(1).max(MAX_PORT).default(DEFAULT_PORT),
    HOST: z.string().min(1).default(DEFAULT_HOST),
    ACCESS_TOKEN: z
      .string()
      .min(MIN_TOKEN_LENGTH)
      .regex(TOKEN_CHARSET, TOKEN_CHARSET_MESSAGE),
    COOKIE_SECURE: flag("1"),
    MODEL_PROVIDER: z.enum(["anthropic", "fake"]).default("anthropic"),
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    ANTHROPIC_MODEL: z.string().min(1).default(DEFAULT_MODEL),
    HF_API_KEY: z.string().min(1).optional(),
    MODEL_TIMEOUT_MS: positiveInt(DEFAULT_TIMEOUT_MS),
    CACHE_DIR: z.string().min(1).default(DEFAULT_CACHE_DIR),
    TRUST_PROXY: flag("0"),
    RATE_LIMIT_PER_IP_HOURLY: positiveInt(DEFAULT_RATE_PER_IP_HOURLY),
    RATE_LIMIT_GLOBAL_DAILY: positiveInt(DEFAULT_RATE_GLOBAL_DAILY),
    NODE_ENV: z.string().optional(),
  })
  .superRefine((raw, ctx) => {
    if (raw.MODEL_PROVIDER === "fake" && raw.NODE_ENV === "production") {
      ctx.addIssue({
        code: "custom",
        path: ["MODEL_PROVIDER"],
        message: "The fake provider is refused when NODE_ENV=production.",
      });
    }
    if (
      raw.MODEL_PROVIDER === "anthropic" &&
      raw.ANTHROPIC_API_KEY === undefined
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "Required when MODEL_PROVIDER is anthropic.",
      });
    }
  });

export type ModelProvider = "anthropic" | "fake";

export type Env = {
  port: number;
  host: string;
  accessToken: string;
  cookieSecure: boolean;
  modelProvider: ModelProvider;
  anthropicApiKey: string | undefined;
  anthropicModel: string;
  /** The Higgsfield key; `undefined` leaves `POST /api/wall/clear` answering `not_configured`. */
  hfApiKey: string | undefined;
  modelTimeoutMs: number;
  cacheDir: string;
  trustProxy: boolean;
  rateLimitPerIpHourly: number;
  rateLimitGlobalDaily: number;
};

export class EnvError extends Error {}

/**
 * Parses and validates the environment. An empty value counts as unset, so a
 * copied `.env.example` with blank keys behaves like one without them.
 * Throws `EnvError` with a readable message when the environment is invalid.
 */
export function loadEnv(
  source: Readonly<Record<string, string | undefined>>,
): Env {
  const present = Object.fromEntries(
    Object.entries(source).filter(
      ([, value]) => value !== undefined && value !== "",
    ),
  );
  const parsed = EnvSchema.safeParse(present);
  if (!parsed.success) {
    throw new EnvError(z.prettifyError(parsed.error));
  }
  const raw = parsed.data;
  return {
    port: raw.PORT,
    host: raw.HOST,
    accessToken: raw.ACCESS_TOKEN,
    cookieSecure: raw.COOKIE_SECURE === "1",
    modelProvider: raw.MODEL_PROVIDER,
    anthropicApiKey: raw.ANTHROPIC_API_KEY,
    anthropicModel: raw.ANTHROPIC_MODEL,
    hfApiKey: raw.HF_API_KEY,
    modelTimeoutMs: raw.MODEL_TIMEOUT_MS,
    cacheDir: raw.CACHE_DIR,
    trustProxy: raw.TRUST_PROXY === "1",
    rateLimitPerIpHourly: raw.RATE_LIMIT_PER_IP_HOURLY,
    rateLimitGlobalDaily: raw.RATE_LIMIT_GLOBAL_DAILY,
  };
}
