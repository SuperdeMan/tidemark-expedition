import { gearName, type NamedGear, caption } from '@core/displayNames';
// Older save data uses whole-set descriptions as the name of an individual
// piece. Keep the stored names and IDs intact, including for search.
const pieces:Readonly<Record<string,string>>={
  [caption('疾战回路胸甲 · 护肩套装')]:caption('疾战回路 · 胸甲'),
  [caption('四象天灾五件套核心甲')]:caption('四象天灾 · 上衣'),
  [caption('夜幕长歌五件套长袍')]:caption('夜幕长歌 · 长袍'),
  [caption('哨阵统领五件套皮甲')]:caption('哨阵统领 · 皮甲'),
  [caption('霜原童谣首饰套')]:caption('霜原童谣 · 手镯'),
};
export function gearLabel(value:string|NamedGear) {
  const name=typeof value==='string'?value:gearName(value);
  const clean=name.replace(/\s*\(Lv\.\d+\s+(?:史诗|传说|神器|稀有)\)$/, '');
  return Object.hasOwn(pieces,clean)?pieces[clean]:clean;
}
