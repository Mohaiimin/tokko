#!/usr/bin/env node
import { main } from '../src/cli.js'
process.stdout.on('error', (e) => process.exit(e.code === 'EPIPE' ? 0 : 1))
try {
  const code = await main(process.argv.slice(2))
  if (code != null) process.exitCode = code
} catch {
  console.error(
    'Tokko could not read this input. Check paths, format and permissions. Try tokko demo or --help.',
  )
  process.exitCode = 1
}
