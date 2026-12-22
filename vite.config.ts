import { defineConfig } from 'vitest/config'

// Relative paths, so the built page also works from a sub-folder.
export default defineConfig({ base: './', test: { include: ['test/**/*.test.ts'] } })
