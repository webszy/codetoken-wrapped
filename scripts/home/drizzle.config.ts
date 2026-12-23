import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  schema: './scripts/home/server/database/schema.ts',
  out: './scripts/home/drizzle',
  dialect: 'sqlite',
})
