import { defineConfig } from 'vitest/config'

// Relative paths, so the built page also works from a sub-folder.
export default defineConfig({ base: './', worker: { format: 'es' }, test: { include: ['test/**/*.test.ts'] } })
