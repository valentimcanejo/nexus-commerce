import { z } from 'zod';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    ORDERS_API_DOWN: z.stringbool().default(false),
    LLM_PROVIDER: z.enum(['fake', 'openai']).default('openai'),
    OPENAI_API_KEY: z
      .string()
      .optional()
      .transform((value) => value || undefined),
    OPENAI_MODEL: z.string().min(1).default('gpt-4.1-mini'),
    STORE: z.enum(['memory', 'redis']).default('memory'),
    REDIS_URL: z
      .union([z.literal(''), z.url({ protocol: /^rediss?$/ })])
      .optional()
      .transform((value) => value || undefined),
  })
  .superRefine((env, ctx) => {
    if (env.LLM_PROVIDER === 'openai' && !env.OPENAI_API_KEY) {
      ctx.addIssue({
        code: 'custom',
        path: ['OPENAI_API_KEY'],
        message: 'OPENAI_API_KEY is required when LLM_PROVIDER=openai',
      });
    }
    if (env.STORE === 'redis' && !env.REDIS_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['REDIS_URL'],
        message: 'REDIS_URL is required when STORE=redis',
      });
    }
    if (env.LLM_PROVIDER === 'fake' && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['LLM_PROVIDER'],
        message: 'LLM_PROVIDER=fake is a demo mode and is not available in production',
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid environment variables:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
