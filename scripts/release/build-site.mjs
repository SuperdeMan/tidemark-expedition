import { build } from 'vite'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { roster } from './site-roster.mjs'
import { releaseAssets } from './assets.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
process.chdir(root)
const read = file => fs.readFileSync(file, 'utf8')
const pkg = JSON.parse(read('package.json'))
assert.deepEqual(JSON.parse(read('data/name-overrides.json')), {})
const out = path.join(root, 'site-dist')
const play = path.join(out, 'play')
const appPath = '/' + pkg.name + '/play/'

// This is a build-time adapter for the hosted client only. Vite handles CSS
// and HTML, but runtime sprite URLs, atlas metadata and audio use strings.
// An absolute project path also works when CSS consumes a JS custom property.
const hostedMedia = {
  name: 'tidemark:hosted-game-media',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/src\/.*\.tsx?$/.test(id)) return
    if (id.endsWith('/src/core/audioManifest.ts')) {
      const original = "return track.file.startsWith('/') ? track.file : `/${track.file}`;"
      assert(code.includes(original), 'Check the hosted audio URL adapter')
      code = code.replace(original, "return '" + appPath + "' + track.file.replace(/^\\//, '');")
    }
    if (/\/src\/(?:ui|render)\//.test(id)) {
      code = code.replace(/(['"`])\/art\//g, '$1' + appPath + 'art/')
      code = code.replace(/'\/'(?=\s*\+\s*\w+\.(?:sheet|coatSheet)\b)/g, JSON.stringify(appPath))
    }
    return { code, map: null }
  }
}

// Build the production client before Vite's in-memory class reader starts.
process.env.NODE_ENV = 'production'
const built = await build({
  base: appPath,
  envFile: false,
  plugins: [hostedMedia],
  build: { outDir: play, sourcemap: false }
})
const media = releaseAssets()
for (const file of media) assert(fs.existsSync(path.join(play,file)), file)
const entry = built.output.find(file => file.isEntry)
assert(entry && read(path.join(play,'index.html')).includes(appPath + entry.fileName))
for (const item of built.output) {
  if (!/\.(?:js|css)$/.test(item.fileName)) continue
  const text = read(path.join(play,item.fileName))
  assert(!/\.jsxDEV\(|\bfileName:[\x27"][A-Za-z]:|\b[A-Za-z]:[\\/]+(?:Users|Personal)[\\/]/.test(text), 'Local path in ' + item.fileName)
  assert(!/['"(\x60]\/(?:art|audio)\//.test(text), 'Unprefixed URL in ' + item.fileName)
}
const roles = await roster()
for (const file of ['index.html','style.css','app.js','mark.svg','battle.mp4']) {
  const body = fs.readFileSync(path.join(root,'site',file))
  const output = file.endsWith('.html') ? body.toString('utf8').replaceAll('{{version}}',pkg.version)
    .replaceAll('{{release}}','https://github.com/SuperdeMan/tidemark-expedition/releases/download/v'+pkg.version+'/'+pkg.name+'-'+pkg.version) : body
  fs.writeFileSync(path.join(out,file),output)
}
for (const file of ['social.jpg','harbor.jpg']) {
  fs.copyFileSync(path.join('docs/images',file),path.join(out,file))
}
for (const file of ['LICENSE','CONTENT.md','THIRD-PARTY-NOTICES.txt']) fs.copyFileSync(file,path.join(out,file))
fs.writeFileSync(path.join(out,'classes.json'),JSON.stringify(roles)+'\n')
fs.writeFileSync(path.join(out,'.nojekyll'),'')
console.log('site-dist/', { version:pkg.version, classes:roles.length, media:media.length, entry:entry.fileName })
