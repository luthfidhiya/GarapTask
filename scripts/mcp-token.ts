// Creates the token an AI agent uses to connect. Any previous token stops working. --revoke only revokes.
import { openDb } from '../server/db.ts'
import { newToken, revokeToken } from '../server/token.ts'

const db = openDb(process.env.DB_PATH || './data/tasks.db')
if (process.argv.includes('--revoke')) {
  console.log(revokeToken({ db }) ? 'Token revoked. The AI agent can no longer connect.' : 'There is no active token.')
} else {
  const url = process.env.MCP_URL || `http://localhost:${process.env.PORT || 3000}/mcp`
  const token = newToken({ db })
  console.log(`New token is active and is shown only once. Run this command in your terminal:

claude mcp add --transport http --scope user garaptask ${url} --header "Authorization: Bearer ${token}"

If it was added before, first run: claude mcp remove --scope user garaptask`)
}
db.close()
