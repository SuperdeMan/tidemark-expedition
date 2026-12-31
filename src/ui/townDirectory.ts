import { gearName, stageName, caption } from '@core/displayNames';
import { TOWN_PRIMARY_ENTRIES, type TownPrimaryId, type TownSubViewId } from './townRoutes';
import {EPIC_UPGRADES,epicUpgradeFor} from '@core/epicUpgrade';
import {weaponTypeName} from '@core/relics';
import type {ExtendedGearSlot} from '@core/progression';
import type { M1CampaignData } from '@core/m1Data';
import { normalizeTownSearch as normalize, stageAliases } from './stageBrowser';

export const TOWN_SHORTCUTS: Partial<Record<TownSubViewId,string>> = {
  dungeons: 'M', journal: 'J', inventory: 'I', build: 'K', forge: 'U',
};
export const TOWN_KEY_ROUTES = new Map(Object.entries(TOWN_SHORTCUTS).map(([sub,key]) =>
  ['Key' + key, sub as TownSubViewId]));

// Share the visible page and tool captions with the directory. Players often
// search for a label they saw on another page rather than the directory title.
export const TOWN_PAGE_TITLES: Partial<Record<TownSubViewId,string>> = {
  inventory:'行囊', build:'技能树', job:'职业导师', quickslots:'双页装配', forge:'装备强化', workshop:'装备制作',
  hell:'史诗图鉴', tower:caption("暮钟塔"), arena:'段位挑战', squad:'等级与派遣', anton:'战况与出击',
};
export const BAG_TOOLS = [
  ['compare','装备试算'], ['offhand','副武器'], ['spares','整理重复'], ['plans','配装方案'], ['honors','荣誉外观'],
] as const;

const names: Record<TownSubViewId, [string, string]> = {
  dungeons: ['战役出征', '选图 主线 街区 地图 难度 助航 深渊模式 继续攻略 续玩 房门 放弃出征 出征进度 待领翻牌 通关奖励 重刷'],
  journal: ['冒险手记', '任务 旅程 记录 战绩 支路委托 任务手册 来信 主线回响 通关记录 觉醒仪式 剧情'],
  inventory: ['行囊与配装', '装备 背包 穿戴 战利品 补齐空位 物品 角色装备 装备背包 背包装备'],
  equipment: ['穿戴与套装', '按部位换装 16槽与本命甲 本职16件 16件装备 装备总览 已穿戴 防具 武器精通 套装进度 本命甲共鸣 卸下'],
  vault: ['账号共享金库', '共享仓库 账号仓库 账号金库 存入 取出 转存 存金库 批量存新款 金库收录'],
  job: ['导师转职', '职业 证书 试炼 师傅 师父 切换职业 转职试炼 职业专精 领取职业专精 强攻 回转'],
  build: ['技能树与加点', caption("技能加点 学习技能 学技能 SP TP 洗点 重置加点 连招 预设 连招排链 隙时剑客 被动 重置 推荐加点 通用技能")],
  curriculum: ['71 职业实练', '实训 课题 结业 待领奖 课程 复练'],
  albert: [caption("洛奇偷师"), caption("借技 偷学 洛奇试炼 折步 回流")],
  quickslots: ['技能快捷栏', '快捷键 技能栏 空槽 上栏 置空 装配快捷栏 技能装配 一键推荐双页 A页 B页'],
  forge: ['装备强化', caption("塔薇 器魂 保底 炉岩炭 首领精髓 打造 装备升级 武器强化 强化装备")],
  workshop: ['装备制作', caption("托伦 工坊 制造 武器 装备打造 制作武器 只看可制作")],
  hell: ['深渊图鉴', '史诗 碎片 深渊兑换 史诗碎片 史诗武器'],
  tower: [caption("暮钟塔"), caption("爬塔 亡者三塔 灰谷")],
  arena: ['武道馆与天梯', '竞技场 段位 PK 登台切磋 助航练习 天梯对战'],
  anton: [caption("烬背攻坚"), '团本 攻坚战 战区 舰炮 讨伐'],
  squad: ['冒险团与派遣', '派遣物资 领取派遣物资 发起派遣 召回派遣 账号加成 冒险团等级 团经验'],
};

export const TOWN_SECTIONS = [
  ['sources','inventory','装备来源','装备掉落 从哪出 缺件 追踪 产地 哪里刷 查装备来源 名器 本职名器 名器制作 名器兑换'],
  ['awakening','job','觉醒试炼','觉醒 一觉 二觉 三觉 真觉 心魔 共享冷却'],
  ['basics','build','基础招式','出招 操作 解锁 等级 职业技能 解锁条件 基础操作 出招表'],
  ['forms','build','技能形态','选用形态 课题招式 恢复原技 穿阵 折锋'],
  ['chronicle','build',caption("裂隙勇者套"),caption("裂隙碎片 兑换")],
  ['talismans','build','护石','CP 护石镶嵌'],
  ['runes','build','符文与改造','九孔 符文镶嵌 姿态 装备联动'],
  ['swap','build','增益换装','buff buff换装 增益强化 换装登记 永久保底'],
  ['commands','quickslots','手搓指令','编辑指令 技能指令 自定义指令 搓招 手搓锁 锁定手搓'],
  ['refine','forge','武器锻造',caption("阿砧 强烈气息 固伤 独立攻击")],
  ['material','forge','材质转换','转甲 防具 转换材质 防具转甲 装备转甲'],
  ['inherit','forge','铭刻继承','装备继承 打造继承 继承装备 装备铭刻 铭刻炉 转移 强化转移'],
  ['enchant','forge','装备附魔','怪物卡片附魔 附魔卡片 附魔宝珠 附魔祭坛 附魔师 卡片来源 更换附魔 装备卡片'],
  ['alchemy','workshop','炼金药剂','药水 药剂 制作 药品补给 斗神 霸体 刺激 玩具 神圣祝福'],
  ['dolls','workshop','支援人偶','控偶师 制作 召唤人偶 28号 人偶出战'],
  ['rest','workshop','旅馆休整',caption("芙宁 芙宁旅馆 免费休整 恢复 恢复活力 回满 补给 补充甘露 旅者的甘露 复活币 补充复活币")],
  ['contract','workshop','晶体契约','晶块 无色契约 属性契约 晶块契约'],
  ['meal','workshop','酒馆料理',caption("弯月酒馆 食物 弥芙 烹饪 出征料理")],
  ['upgrade','workshop','工坊升级','副职业'],
  ['market','workshop',caption("游商里德黑市"),'交易 商人 报价'],
  ['pot','workshop',caption("陶罐商袖珍罐"),'开罐'],
  ['wish','hell','我的心愿','管理心愿 许愿 自动推荐 目标 心愿单'],
  ['sets','hell','85 级套装','套装 史诗套装 套装兑换 定向兑换 缺件 套装图鉴'],
  ['great','hell','史诗升阶',caption("升阶 武器升阶 装备升阶 武器升级 史诗武器升级 升级武器 瑟琳 大空痕升阶 空痕剑升阶")],
  ['ancient','hell','远古兑换',caption("镇魂石 陨晶 铸王 悲鸣 银槲 释魂 传说保底")],
  ['despair','tower',caption("绝境高塔"),caption("寂锋 礼盒 自选盒 85史诗武器自选 武器礼盒")],
  ['illusion','tower',caption("迷梦塔"),'峡谷'],
  ['replay','arena','天梯回放','录像 校验 天梯录像 武道馆回放 观看录像 连招示范'],
  ['raidshop','anton','攻坚兑换',caption("烬背巨兽兑换台 烬背巨兽红豆 初烬 曜心 吞潮 首通五选一 灵魂碎片 升阶 改型")],
  ['companions','squad','同行副官','同伴 角色编队 账号角色 战术轮盘 副官'],
  ['assist','squad','支援兵编队','援护 呼叫支援 主力支援'],
  ['garrison','squad','守备副队',caption("烬背巨兽守备 副队编队 防线守备")],
] as const satisfies ReadonlyArray<readonly [string, TownSubViewId, string, string]>;

export type TownSection = typeof TOWN_SECTIONS[number][0];
export type BagAction = typeof BAG_TOOLS[number][0];
export type MenuAction = BagAction | 'status' | 'lobby' | 'controls' | 'settings' | 'display' | 'diagnostics'
  | 'residents' | 'dojo' | 'duel' | 'lorien' | 'thunder' | 'studio';
export type Destination = { sub: TownSubViewId; section?: TownSection; gearSlot?:ExtendedGearSlot; gearTemplate?:string; gearUid?:string; raidUpgrade?:boolean } | { action: MenuAction } | {stageId:string};
export type DirectoryItem = { label: string; aliases: string; group: TownPrimaryId; key?: string } & Destination;
const extras: DirectoryItem[] = [
  { group:'map', action:'residents', label:'街区居民', aliases:'找居民 NPC 人物 街区对话 街道 城镇行走 进入街区走动 纪念品'},
  { group:'map', action:'dojo', label:caption("岑岳修炼场"), aliases:caption("岑岳 练习 木桩 觉醒试演 训练场 打桩 伤害统计 专项训练 遮名试武 名器试武 靶标") },
  { group:'endgame', action:'duel', label:'同屏双人', aliases:'同屏双人武道馆 本地双人对战 左区 右区 数字小键盘 对战 2p 双人 PK 双人模式' },
  { group:'map', action:'lorien', label:caption("松灯林首房试武"), aliases:'武器 练习' },
  { group:'map', action:'thunder', label:'雷鸣试招', aliases:'练习' },
  { group:'map', action:'studio', label:'帧盒工坊', aliases:'编辑 时间轴 判定 命中框 逐帧 帧盒编辑' },
  { group:'bag', action:'status', label:'角色状态', aliases:'状态 面板 属性 物攻 魔攻 力量 智力 防御 角色属性 角色面板 综合面板 属性面板 持有材料 旅程与材料 金币 战意 生命 魔力 血蓝', key:'P' },
  { group:'bag', action:'plans', label:'我的配装', aliases:'保存配装 方案 整套试算 一键换装 快速换装 配装预设'},
  { group:'bag', action:'honors', label:'领取荣誉外观', aliases:'称号 宠物 天空 时装 光环 纪念 荣誉奖励'},
  { group:'bag', action:'compare', label:'装备对比与试算', aliases:'装备比较 换装对比 伤害试算 同靶试算 试招 15秒 30秒 完整单招'},
  { group:'bag', action:'spares', label:'分解多余装备', aliases:'装备分解 分解装备 批量分解 分解保护 整理 多余 重复装备 分解机 清理背包'},
  { group:'bag', action:'offhand', label:'登记副武器', aliases:'F2 热切 切换武器 武器切换 备用武器 双武器 解除副武器 设为副武器'},
];
export const SYSTEM_ACTIONS: DirectoryItem[] = [
  { group:'bag', action:'lobby', label:'角色大厅', aliases:'选人 选角 初始职业 切换角色 换角色 角色改名 新建角色 创建角色' },
  { group:'bag', action:'controls', label:'控制与改键', aliases:'键盘与手柄 手柄 控制设置 按键设置 改键 战斗按键 键位设置 经典键位 WASD 键盘 操作 Xbox PlayStation PS手柄' },
  { group:'bag', action:'settings', label:'游戏设置', aliases:'常规 战斗设置 声音设置 调整音量 音量设置 画面设置 音乐 音效 关闭震屏 静音 紧凑战斗栏 出征计时 减少动态效果 突出战斗提示 简化特效'},
  { group:'bag', action:'display', label:'显示与存档', aliases:'窗口 全屏 无边框 存档目录 备份存档 打开存档目录 显示设置 F11 Alt+Enter'},
  { group:'bag', action:'diagnostics', label:'游戏诊断', aliases:'版本 诊断摘要 复制 FPS 性能'},
];

const direct: DirectoryItem[] = TOWN_PRIMARY_ENTRIES.flatMap(entry =>
  entry.subViews.map(({id,label}) => ({
    sub:id, group:entry.id, label:names[id][0], key:TOWN_SHORTCUTS[id],
    aliases:[label,TOWN_PAGE_TITLES[id],entry.defaultSub===id && entry.label,names[id][1]].filter(Boolean).join(' '),
  })));

const sections: DirectoryItem[] = TOWN_SECTIONS.map(([section,sub,label,aliases]) => ({
  section, sub, label, aliases, group:direct.find(item => 'sub' in item && item.sub === sub)!.group,
}));

const all = [...direct, ...extras, ...sections, ...SYSTEM_ACTIONS];

function indexItem(item:DirectoryItem) {
  const caption='action' in item ? BAG_TOOLS.find(([action])=>action===item.action)?.[1] : undefined;
  const labels = item.aliases.split(' ');
  if (caption) labels.push(caption);
  return {item,label:normalize(item.label),aliases:labels.filter(Boolean).map(normalize)};
}
const directoryIndex = all.map(indexItem);
const upgradeLinks:DirectoryItem[]=EPIC_UPGRADES.map(r=>({
  sub:'hell',section:'great',group:'endgame',gearTemplate:r.sourceTemplateId,
  label:'史诗升阶 · '+weaponTypeName(r.type),aliases:'',
}));

export function searchTown(query:string, world?:M1CampaignData) {
  const q = normalize(query);
  if (!q) return [];
  const group = DIRECTORY_GROUPS.find(g => normalize(g.title) === q);
  if (group) return group.items;
  const words = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  const score = ({item,label,aliases}:ReturnType<typeof indexItem>) => {
    if (q === label || item.key?.toLowerCase() === q) return 0;
    if (aliases.includes(q)) return 1;
    if (label.includes(q)) return 2;
    if (aliases.some(alias => alias.includes(q))) return 3;
    if (words.length > 1 && words.every(w => label.includes(w) || aliases.some(a=>a.includes(w)))) return 4;
    return 5;
  };
  const maps = world?.dungeons.map(d => indexItem({
    stageId:d.id, group:'map', label:stageName(d),
    aliases:stageAliases(world,d).join(' '),
  })) ?? [];
  // Keep a player who remembers an old route or types a specific weapon on
  // that recipe, even when a different weapon is currently equipped.
  if(world && /(升阶|升级)/.test(q)){
    const word=q.replace(/升阶|升级|武器/g,'').replace(/[-—]/g,'');
    if(word && word!=='装备'&&word!=='史诗'){
      const exact=EPIC_UPGRADES.findIndex(r=>weaponTypeName(r.type)===word);
      if(exact>=0)return [upgradeLinks[exact]];
      const targets=new Map(world.epicPool.map(g=>[g.id,normalize(gearName(g)).replace(/[-—]/g,'')]));
      const matching:DirectoryItem[]=[];
      upgradeLinks.forEach((link,i)=>{
        const r=EPIC_UPGRADES[i];
        const inputs=r.sources.filter(id=>targets.get(id)?.includes(word));
        const source=inputs.find(id=>targets.get(id)===word)??(inputs.length===1?inputs[0]:undefined);
        if(source&&'sub' in link)matching.push({...link,gearTemplate:source});
        else if(inputs.length||[r.targetTemplateId,r.pursuit].some(id=>targets.get(id)?.includes(word)))matching.push(link);
      });
      if(matching.length)return matching;
    }
  }
  return [...directoryIndex,...maps].map(hit => ({item:hit.item,rank:score(hit)})).filter(hit => hit.rank < 5)
    .sort((a,b) => a.rank - b.rank).map(hit => hit.item);
}

// Organise the full menu by player intent. The hub still owns the actual target and breadcrumb.
const menuOrder:Record<TownPrimaryId,[string,string[]]>={
  map:['出征与冒险团',['dungeons','journal','action/residents','workshop/rest','squad','squad/companions','squad/assist','squad/garrison','action/dojo','action/lorien','action/thunder','action/studio']],
  bag:['角色与装备',['action/status','inventory','equipment','action/compare','action/plans','action/offhand','action/honors','inventory/sources','action/spares','vault']],
  skills:['技能与转职',['build','build/basics','quickslots','quickslots/commands','build/forms','build/talismans','build/runes','build/swap','build/chronicle','job','job/awakening','albert','curriculum']],
  craft:['强化与制作',['forge','forge/refine','forge/material','forge/inherit','forge/enchant','workshop','workshop/upgrade','workshop/alchemy','workshop/dolls','workshop/contract','workshop/meal','workshop/market','workshop/pot']],
  endgame:['终局与对战',['hell','hell/wish','hell/sets','hell/great','hell/ancient','tower','tower/despair','tower/illusion','anton','anton/raidshop','arena','arena/replay','action/duel']],
};
const cards=[...direct,...extras,...sections];
export const DIRECTORY_GROUPS=TOWN_PRIMARY_ENTRIES.map(entry=>{
  const [title,order]=menuOrder[entry.id];
  const items=order.map(key=>cards.find(card=>destinationKey(card)===key)!);
  return {...entry,title,items};
});

/** Jump from the quick rail without keeping stale DOM handles or save data. */
export function destinationKey(d: Destination) {
  if ('stageId' in d) return 'map/' + d.stageId;
  if ('action' in d) return 'action/' + d.action;
  if(d.section==='great' && d.gearTemplate)return 'hell/great/'+(epicUpgradeFor(d.gearTemplate)?.sourceTemplateId??d.gearTemplate);
  return d.sub + (d.section ? '/' + d.section : '');
}
export const favoriteChoices = [...direct,...sections,...extras,...SYSTEM_ACTIONS];
export function resolveFavorites(raw:unknown) {
  if (!Array.isArray(raw)) return [];
  const choices=[...favoriteChoices,...upgradeLinks];
  // Old pins use their original template ID. Keep them even when the
  // recommended input for a weapon has changed.
  const keys=raw.map(k=>{
    if(typeof k!=='string'||!k.startsWith('hell/great/'))return k;
    const route=epicUpgradeFor(k.slice('hell/great/'.length));
    return route?'hell/great/'+route.sourceTemplateId:k;
  });
  return [...new Set(keys)].map(value=>choices.find(item=>destinationKey(item)===value))
    .filter((item):item is DirectoryItem=>!!item).slice(0,4);
}
