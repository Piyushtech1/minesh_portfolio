import { readFileSync, existsSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const linked = resolve(root, '.vercel/project.json')
if (!existsSync(linked)) {
  console.error('Link this directory first with: npx vercel@latest link')
  process.exit(1)
}
const settings = parseEnv(readFileSync(resolve(root, 'server/.env'), 'utf8'))
const keys = [
  'MONGODB_URI', 'MONGODB_DB', 'R2_ACCOUNT_ID', 'R2_BUCKET',
  'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'ADMIN_USERNAME', 'ADMIN_PASSWORD',
]
const missing = keys.filter(key => !settings[key]?.trim())
if (missing.length) {
  console.error('Missing settings: ' + missing.join(', '))
  process.exit(1)
}
// Send values through stdin so secrets never appear in command arguments or Git.
const input = keys.map(key => key + '=' + JSON.stringify(settings[key])).join('\n') + '\n'
const args = [
  '--yes', 'vercel@latest', 'env', 'set', '--file', '-',
  '--environment', 'production', '--type', 'secret',
]
if (process.argv.includes('--force')) args.push('--force')
const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', args, {
  cwd: root, input, encoding: 'utf8', shell: process.platform === 'win32',
  stdio: ['pipe', 'pipe', 'pipe'], timeout: 180000,
})
if (result.status !== 0) {
  console.error('Vercel sync failed. Check your login, linked project and CLI version.')
  console.error('For existing variables, rerun with --force to replace them.')
  process.exit(1)
}
console.log('Production environment variables synced to the linked Vercel project.')
