const $ = id => document.getElementById(id)
const search = $('query')
const grid = $('grid')
const skills = $('skill-list')
const filterButtons = [...document.querySelectorAll('[data-filter]')]
const copy = $('copy')
const order = ['coral_anchor','weapon_master','launcher','striker','ink_walker','elementalist','ranger','summoner','vanguard','rogue']
const pageSize = 10
const initialLanguage = new URL(location.href).searchParams.get('lang')
let en = initialLanguage === 'en' || (initialLanguage !== 'zh' && !navigator.language.toLowerCase().startsWith('zh'))
let classes = []
let active = ''
let page = 0
let group = 'all'
let matching = []
let timer, shareTimer
const t = (zh, english) => en ? english : zh
const normalized = value => value.normalize('NFKC').toLowerCase().replace(/[\s_·:：-]/g,'')
const words = name => name.split('_').map(s => s[0].toUpperCase()+s.slice(1)).join(' ')
const weaponNames = {lightsabre:'Light Blade',bludgeon:'Blunt Weapon',zanbato:'Greatsword',auto_gun:'Auto Pistol',
  chakra_weapon:'Kunai',court_blade:'Short Katana',maul_blade:'Heavy Blade',anchor:'Gun Anchor',rod:'Wand',bowgun:'Hand Crossbow'}
const jobNames = {coral_anchor:'Harbor Warden',vanguard:'Halberd Vanguard',ink_walker:'Ink Walker',launcher:'Gunner'}
const toEnglish = id => jobNames[id] || words(id)
const translatedWeapon = id => weaponNames[id] || words(id)
const element = (tag,text,cls) => {
  const el = document.createElement(tag)
  if(text) el.textContent = text
  if(cls) el.className = cls
  return el
}

function translate() {
  document.documentElement.lang = en ? 'en' : 'zh-CN'
  document.title = en ? 'Tidemark Expedition · Side-scrolling action RPG' : '潮痕远征 · Tidemark Expedition | 横版动作 RPG'
  for(const node of document.querySelectorAll('[data-en]')){
    node.dataset.zh ??= node.textContent
    node.textContent = en ? node.dataset.en : node.dataset.zh
  }
  $('locale').textContent = t('EN','中文')
  $('locale').setAttribute('aria-label',t('Switch to English','切换至简体中文'))
  $('guide').href = 'https://github.com/SuperdeMan/tidemark-expedition/blob/main/docs/'+t('PLAY.md','EN.md')
  search.placeholder = t('试试「光剑」「拔刀式」或「手炮」','Try “katana”, “launcher” or “ink walker”')
  search.setAttribute('aria-label',t('搜索职业、武器或招式','Find a class, weapon or skill'))
  for(const [key,zh,english] of [['prev','上一页','Previous page'],['next','下一页','Next page'],['close-list','关闭','Close']]){
    $(key).setAttribute('aria-label',t(zh,english))
  }
  if(classes.length) render()
}
$('locale').onclick = () => {
  en = !en
  const url = new URL(location.href)
  url.searchParams.set('lang',t('zh','en'))
  history.replaceState(null,'',url)
  translate()
}

function details(item) {
  clearTimeout(timer)
  clearTimeout(shareTimer)
  $('share').textContent=t('复制职业链接','Copy link')
  copy.textContent = t('复制职业名','Copy Chinese name')
  $('portrait').src = './play/art/world/awakening/'+item.id+'.webp'
  $('family').textContent = en ? toEnglish(item.id)+' · '+(item.group==='voyage'?'Voyage':'Core') :
    (item.group==='voyage'?'远航流派':item.family)+'  /  '+item.skills.length+' 招'
  $('role-name').textContent = item.name + (item.alias ? ' · '+item.alias : '')
  $('weapons').textContent = item.weapons.map(([id,cn])=>en?translatedWeapon(id):cn).join('  /  ')
  $('chain').replaceChildren(...item.route.map(move=>{
    const li=element('li')
    li.append(element('kbd',move.key),element('span',move.name))
    return li
  }))
  $('advice').textContent = t(item.advice,'Use these keys in class practice. The Chinese skill names match the in-game labels.')
  $('all-skills').textContent = t('查看全部 '+item.skills.length+' 招　↗','All '+item.skills.length+' skills  ↗')
  $('skills').replaceChildren(...[...item.skills].sort((a,b)=>a[2]-b[2]).map(([name,alt,level])=>{
    const li = element('li')
    li.append(element('span','Lv.'+level),element('b',name+(alt&&name!==alt?' · '+alt:'')))
    return li
  }))
  $('list-title').textContent = item.name+' · '+ t('招式','Skills')
}

function showClass(id,share=true){
  const item = classes.find(c=>c.id===id)
  if(!item)return
  active = id
  for(const b of grid.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.id===active))
  details(item)
  if(share)history.replaceState(null,'','#class-'+id)
}
function render(){
  const needle = normalized(search.value)
  const exactType = needle && classes.some(c=>c.weapons.some(([id,cn])=>[cn,normalized(translatedWeapon(id))].includes(needle)))
  matching=classes.filter(c=>{
    if(group!=='all'&&group!==c.group)return false
    if(exactType)return c.weapons.some(([id,cn])=>cn===needle||normalized(translatedWeapon(id))===needle)
    return !needle||c.index.some(s=>s.includes(needle))
  })
  const total = Math.ceil(matching.length/pageSize)
  page=Math.max(0,Math.min(page,total-1))
  const visible=matching.slice(page*pageSize,(page+1)*pageSize)
  $('page').textContent=total ? (page+1)+' / '+total : '0 / 0'
  $('count').textContent=matching.length+' / '+classes.length
  $('prev').disabled=page===0
  $('next').disabled=page>=total-1
  for(const b of filterButtons)b.setAttribute('aria-pressed',String(b.dataset.filter===group))
  grid.replaceChildren(...visible.map(c=>{
    const b=element('button',null,'champion')
    b.type='button'
    b.dataset.id=c.id
    b.title=c.name+' · '+toEnglish(c.id)
    const face=element('span',null,'face')
    const img=element('img')
    img.src='./play/art/world/portraits/'+c.id+'.webp'
    img.alt=''
    face.append(img)
    b.append(face,element('span',c.name))
    b.onclick=()=>showClass(c.id)
    return b
  }))
  $('profile').hidden=!total
  $('no-results').hidden=!!total
  if(total){
    showClass(visible.some(c=>c.id===active)?active:visible[0].id,false)
  }else{
    const reset=element('button',t('查看全部职业','Show all classes'))
    reset.onclick=()=>{openClass();search.focus()}
    $('no-results').replaceChildren(t('没有找到匹配的职业。试试其他招式或武器。','No matches. Try another weapon or class.'),reset)
  }
}
function openClass(id){
  search.value=''
  group='all'
  const index=classes.findIndex(c=>c.id===id)
  active=classes[Math.max(index,0)].id
  page=Math.floor(Math.max(index,0)/pageSize)
  render()
}
function fromLocation(){
  const match=location.hash.match(/^#class-([a-z0-9_]+)$/)
  if(!match||!classes.length)return
  openClass(match[1])
  $('classes').scrollIntoView({block:'start'})
}
function showSelection(){
  if(!classes.length)return
  render()
  history.replaceState(null,'',matching.length ? '#class-'+active : '#classes')
}
search.oninput=()=>{page=0;showSelection()}
for(const b of filterButtons)b.onclick=()=>{group=b.dataset.filter;page=0;showSelection()}
$('prev').onclick=()=>{page--;showSelection()}
$('next').onclick=()=>{page++;showSelection()}
$('all-skills').onclick=e=>{e.preventDefault();skills.showModal()}
$('close-list').onclick=()=>skills.close()
skills.onclick=e=>{if(e.target===skills)skills.close()}
copy.onclick=async()=>{
  const name=classes.find(c=>c.id===active)?.name
  if(!name)return
  try{
    await navigator.clipboard.writeText(name)
    copy.textContent=t('已复制','Copied')
  }catch{
    const range=document.createRange()
    range.selectNodeContents($('role-name'))
    const selection=getSelection()
    selection.removeAllRanges()
    selection.addRange(range)
    copy.textContent=t('请手动复制','Copy selection')
  }
  clearTimeout(timer)
  timer=setTimeout(()=>{copy.textContent=t('复制职业名','Copy Chinese name')},2500)
}
$('share').onclick=async()=>{
  const url = new URL(location.href)
  url.hash='class-'+active
  history.replaceState(null,'',url)
  try{
    await navigator.clipboard.writeText(url.href)
    $('share').textContent=t('链接已复制','Link copied')
  }catch{
    $('share').textContent=t('请复制地址栏链接','Copy the address bar URL')
  }
  clearTimeout(shareTimer)
  shareTimer=setTimeout(()=>{$('share').textContent=t('复制职业链接','Copy link')},2500)
}
document.querySelector('.hero-credit').onclick = e => {
  if (e.currentTarget.hash === location.hash) fromLocation()
}
window.addEventListener('hashchange',fromLocation)
translate()
fetch('./classes.json').then(response=>{
  if(!response.ok)throw Error('Cannot load roster')
  return response.json()
}).then(items=>{
  const priority=id=>{const i=order.indexOf(id);return i===-1?order.length:i}
  classes=items.sort((a,b)=>priority(a.id)-priority(b.id))
  for(const c of classes)c.index=[c.id,toEnglish(c.id),c.name,c.family,c.alias,...c.awakenings,
    ...c.weapons.flatMap(([id,cn])=>[id,cn,translatedWeapon(id)]),...c.skills.flatMap(([a,b])=>[a,b])].filter(Boolean).map(normalized)
  document.querySelector('.codex').hidden=false
  render()
  fromLocation()
  $('loading').hidden=true
}).catch(()=>{
  $('loading').textContent=t('职业数据加载失败，请刷新重试。','The roster could not load. Refresh to try again.')
  document.querySelector('.codex').hidden=true
})

const video=document.querySelector('video')
if('IntersectionObserver' in window&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&!navigator.connection?.saveData){
  let started=false
  const observe=new IntersectionObserver(([entry])=>{
    if(entry.isIntersecting&&!started){
      started=true
      video.play().catch(()=>{})
    }else if(!entry.isIntersecting&&!video.paused)video.pause()
  },{threshold:0.3})
  observe.observe(video)
}
