import { createServer } from 'vite'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

/** The handbook reads the same V36 class packs and practice routes as the client. */
export async function roster() {
  const server = await createServer({
    appType: 'custom', logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] }
  })
  try {
    const load = name => server.ssrLoadModule('/src/core/' + name + '.ts')
    const c = await load('index')
    const { JOB_LABELS_CN } = await load('progression')
    const { profession } = await load('professions')
    const { getVisibleSkillCatalog } = await load('skillRoster')
    const { voyages, isVoyage } = await load('voyages')
    const { weaponTypeName } = await load('relics')
    const coreData = c.loadValidatedGameData()
    const m1Data = c.loadM1CampaignData()
    const classes = Object.keys(coreData.classPacks).map(id => {
      const role = JOB_LABELS_CN[id]
      const alt = voyages[id]?.classicAliasCn
      const lesson = profession(id)
      const skills = getVisibleSkillCatalog(id, c.CURRENT_WEAPON_RULES, {coreData, m1Data})
      const route = [...lesson.route].map(key => {
        const skill = skills.find(s => s.slotKey === key)
        assert(skill, 'Invalid lesson key for ' + id + '/' + key)
        return {key, name:skill.name, level:skill.unlockLevel}
      })
      const image = kind => path.join('public/art/world',kind,id+'.webp')
      for(const kind of ['portraits','awakening'])assert(fs.existsSync(image(kind)),image(kind))
      return {
        id, name:role.base, alias:alt && alt !== role.base ? alt : '',
        group:isVoyage(id) ? 'voyage' : 'base', family:role.lineageCn,
        weapons:role.allowedWeapons.map(sub => [sub, weaponTypeName(sub)]),
        route, advice:lesson.advice.replace('试炼只要求完成下列操作。',''),
        awakenings:coreData.classPacks[id].awakeningTitles,
        skills:skills.map(s => [s.name, s.displayName || '', s.unlockLevel])
      }
    })
    assert.equal(classes.length,71)
    assert.equal(classes.filter(c=>c.group==='voyage').length,43)
    assert.equal(classes.reduce((total,c)=>total+c.skills.length,0),1087)
    assert.equal(new Set(classes.flatMap(c=>c.weapons.map(w=>w[0]))).size,43)
    return classes
  } finally {
    await server.close()
  }
}
