import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode }) => {
  const envDir = fileURLToPath(new URL('.', import.meta.url))
  const env = loadEnv(mode, envDir, 'VITE_')
  const demoOnly = (process.env.VITE_DEMO_ONLY ?? env.VITE_DEMO_ONLY) === 'true'
  if (demoOnly) return { plugins: [react()], define: { 'import.meta.env.VITE_API_URL': 'undefined' } }
  const apiUrl = process.env.VITE_API_URL ?? env.VITE_API_URL
  const parsed = URL.parse(apiUrl ?? '')
  if (!parsed || !/^https?:\/\//i.test(apiUrl) || /[\s?#]/.test(apiUrl) || parsed.username || parsed.password) {
    throw new Error('VITE_API_URL debe ser una URL HTTP(S) absoluta sin credenciales, consulta ni fragmento')
  }

  return { plugins: [react()] }
})
