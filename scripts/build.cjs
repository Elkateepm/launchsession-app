// `npm run build`. Passes on only the settings browsers need, then checks that
// the built files hold nothing private. If they do, the build fails and the live
// site stays as it was.
const { spawnSync } = require('node:child_process')
const { join, relative } = require('node:path')
const { FOR_BROWSERS, filesWithSecrets } = require('./bundle-secrets.cjs')

const root = join(__dirname, '..')
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('REACT_APP_')))
// Always set, even when empty: webpack only swaps in settings that exist.
for (const name of FOR_BROWSERS) env[name] = process.env[name] || ''

const build = spawnSync(process.execPath, [require.resolve('react-scripts/bin/react-scripts.js'), 'build'], { cwd: root, env, stdio: 'inherit' })
if (build.status !== 0) process.exit(build.status || 1)

const found = filesWithSecrets(join(root, 'build'), process.env)
for (const { file, kinds } of found) console.error(`${relative(root, file)} contains ${kinds.join(' and ')}.`)
if (found.length) {
  console.error('Build stopped: these files are public.')
  process.exit(1)
}
console.log('Checked the public files: no secrets.')
