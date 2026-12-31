import {memo} from 'react';
import {bossRoute,resolveNeighborCoord,type DungeonDefinition,type DungeonRoomDef} from '@core/index';

const label=(r:DungeonRoomDef)=>r.side?.name ?? r.patrol?.name ??
  (r.type==='boss'?'关底':r.type==='entry'?'入口':r.fairyType?'神坛':'战斗');

export const RouteMap=memo(function RouteMap({dungeon:d,at,cleared=''}:{
  dungeon:DungeonDefinition;at?:string;cleared?:string;
}){
  const done=new Set(cleared.split(','));
  const rooms=d.rooms.map(r=>{
    const [x,y]=r.coord.split('_').map(Number);
    return {...r,x:x*22,y:y*17};
  });
  const xs=rooms.map(r=>r.x),ys=rooms.map(r=>r.y);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x+24,h=Math.max(...ys)-y+19;
  let here=at??rooms[0].coord;
  const path=bossRoute(d,here).map(dir=>{
    const next=resolveNeighborCoord(here,dir);
    const id=[here,next].sort().join('/');
    here=next;
    return id;
  });
  return <svg className="route-map" viewBox={[x-12,y-9,w,h].join(' ')}
      width={w} height={h} role="img" aria-label={'地图 · 还需前进 '+path.length+' 间'}>
    <title>金线通往关底，菱形为支路或装备密库，蓝旗为侧翼哨站，星标为精灵</title>
    {rooms.flatMap(r=>r.doors.filter(dir=>dir==='east'||dir==='south').map(dir=>{
      const key=[r.coord,resolveNeighborCoord(r.coord,dir)].sort().join('/');
      return <path key={key} d={'M '+r.x+' '+r.y+(dir==='east'?' h22':' v17')}
        stroke={path.includes(key)?'#ffc362':'#97a3ae'} strokeWidth={path.includes(key)?3:2}/>;
    }))}
    {rooms.map(r=>{
      const boss=r.type==='boss',cache=r.patrol?.formation==='cache'||!!r.side;
      const active=at===r.coord,clear=done.has(r.coord);
      const outpost=r.patrol?.formation==='outpost';
      const ink=active?'#fff4bd':clear?'#74bcb8':boss?'#ff8b81':outpost?'#77e2ff':cache?'#ffd47a':r.fairyType?'#a6ed9a':'#c0c4cb';
      return <g key={r.coord} transform={'translate('+r.x+' '+r.y+')'}>
        <title>{boss&&d.endTier==='elite'?'精英关底':label(r)}{active?' · 当前':clear?' · 已通过':''}</title>
        <rect x="-7.5" y="-5.5" width="15" height="11" rx="1.6" stroke={ink} strokeWidth={active?2.2:1}
          fill={active?'#bd721e':boss?'#902d36':clear?'#124148':'#27242d'}/>
        {active?<circle r="3.2" fill="#fff"/>:clear?<path d="M-4 0l3 3 5-6" stroke={ink} fill="none" strokeWidth="1.8"/>:
          outpost?<path d="M-3 4V-4L4 -2 -3 1" stroke={ink} fill={ink} strokeWidth="1.3"/>:
          boss&&d.endTier==='elite'?<path d="M-4 -3L0 -4 4 -3 3 2 0 4 -3 2Z" fill={ink}/>:
          boss?<path d="M-5 -3l3 2 2-3 2 3 3-2-1 6h-8z" fill="#fff2c2"/>:
          cache?<path d="M0 -4L5 0 0 4 -5 0Z" fill={ink}/>:r.fairyType?<path d="M0 -5L1 -1 5 0 1 1 0 5 -1 1 -5 0 -1 -1Z" fill={ink}/>:
          r.type==='entry'?<path d="M-4 -3L4 0 -4 3Z" fill="#91dff5"/>:null}
      </g>;
    })}
  </svg>;
});
