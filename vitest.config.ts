import { defineConfig } from "vitest/config";
import path from "path";
// Testes unitários rápidos, sem navegador.
export default defineConfig({ resolve: { alias: { "@": path.resolve(__dirname, "src") } }, test: { include: ["tests/**/*.test.ts"] } });
