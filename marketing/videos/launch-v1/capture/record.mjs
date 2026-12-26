import { execFileSync } from 'node:child_process'
const takes = process.argv.slice(2)
for (const name of takes.length ? takes : ['rain', 'home', 'report']) {
  if (!['rain', 'home', 'report'].includes(name)) throw Error('Unknown take ' + name)
  execFileSync(process.execPath, ['capture/' + name + '.mjs'], { stdio: 'inherit' })
}
