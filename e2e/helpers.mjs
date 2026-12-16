import { spawn } from 'node:child_process'
import puppeteer from 'puppeteer-core'

export const CHROME = process.env.CHROME_PATH || '/usr/bin/google-chrome'

/** Starts the Vite dev server on a free port and resolves with its URL and a stop function. */
export function startServer(port = 5199) {
  const child = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--host', '127.0.0.1'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: true,
  })
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('dev server did not start')), 60000)
    child.stdout.on('data', (d) => {
      if (String(d).includes('Local')) {
        clearTimeout(timer)
        resolve({ url: `http://127.0.0.1:${port}/`, stop: () => process.kill(-child.pid, 'SIGTERM') })
      }
    })
    child.on('error', reject)
  })
}

export async function launch(extraArgs = []) {
  return puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--window-size=1280,900', ...extraArgs],
    defaultViewport: { width: 1280, height: 900 },
  })
}
