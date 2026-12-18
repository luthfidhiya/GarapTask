// Sets APP_PASSWORD_HASH in .env. With --print, the value is only printed.
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

// Read from the terminal, not an argument, so the password stays out of shell history.
process.stderr.write('New password (at least 10 characters): ')
let password = ''
for await (const line of console) { password = line; break }
if (password.length < 10 || password.length > 200) {
  console.error('The password must be 10 to 200 characters long. .env was not changed.')
  process.exit(1)
}
// Base64 so the $ signs in the hash survive .env parsing and Docker Compose interpolation.
const entry = 'APP_PASSWORD_HASH=' + Buffer.from(await Bun.password.hash(password)).toString('base64')

if (process.argv.includes('--print')) {
  console.log(entry)
} else {
  const old = readFileSync(existsSync('.env') ? '.env' : '.env.example', 'utf8')
  const lines = old.split('\n').filter((l) => !l.startsWith('# Password dev')) // old dev password note
  const at = lines.findIndex((l) => l.startsWith('APP_PASSWORD_HASH='))
  if (at < 0) lines.unshift(entry)
  else lines[at] = entry
  writeFileSync('.env', lines.join('\n'), { mode: 0o600 })
  chmodSync('.env', 0o600)
  console.log('Password saved to .env. Restart the app to apply it.')
}
process.exit(0)
