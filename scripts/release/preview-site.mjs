import { preview } from 'vite'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../',import.meta.url))
process.chdir(root)
const {name} = JSON.parse(fs.readFileSync('package.json','utf8'))
if(!fs.existsSync('site-dist/play/index.html') || !fs.existsSync('site-dist/classes.json')){
  throw Error('Run npm run build:site first.')
}
export const server = await preview({
  root, configFile:false, envFile:false, appType:'mpa',
  base:'/'+name+'/',
  build:{outDir:'site-dist'},
  preview:{host:'127.0.0.1',port:1424,strictPort:true,open:false}
})
server.printUrls()
