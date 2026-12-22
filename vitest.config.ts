import { defineConfig } from 'vitest/config'
// Las pruebas de base comparten una base de datos: los archivos van de a uno.
export default defineConfig({ test: { fileParallelism: false, testTimeout: 60_000, hookTimeout: 60_000 } })
