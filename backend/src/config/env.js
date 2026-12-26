import 'dotenv/config';
import { z } from 'zod';

// Stop at startup if configuration is wrong, instead of failing later.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().startsWith('mysql://'),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
});

export const env = schema.parse(process.env);
