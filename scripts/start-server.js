import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const serverEntry = fileURLToPath(
  new URL('../node_modules/json-server/lib/bin.js', import.meta.url),
)
const databasePath = process.env.JSON_SERVER_DB ?? 'db.json'
const port = process.env.PORT ?? '3001'
const host = process.env.JSON_SERVER_HOST ?? 'localhost'
const server = spawn(
  process.execPath,
  [serverEntry, databasePath, '--host', host, '--port', port],
  {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'production' },
  },
)

server.once('error', (error) => {
  console.error(`[server] Unable to start JSON Server: ${error.message}`)
  process.exitCode = 1
})

server.once('exit', (code, signal) => {
  if (signal) {
    process.exitCode = 1
  } else {
    process.exitCode = code ?? 1
  }
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    server.kill(signal)
  })
}
