import type { WorldArt } from './worldArt';
import { stageKey } from './worldLooks';
import { Container, Graphics, Sprite, Text, TextStyle } from 'pixi.js';
import {
  DOOR_ZONES,
  WALKABLE_X_MAX,
  WALKABLE_X_MIN,
  WALKABLE_Y_MAX,
  WALKABLE_Y_MIN,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  bossRoute,
  resolveNeighborCoord,
  type DungeonDefinition,
  type DungeonRoomDef,
  type RoomGeometry,
} from '@core/index';
import { midBackdropFrame, type CameraLayerOffsets } from './roomCamera';

interface ThemePalette {
  sky: number;
  midWall: number;
  pillar: number;
  floorA: number;
  floorB: number;
  accent: number;
  ambientGlow: number;
}

const THEME_PALETTES: Record<string, ThemePalette> = {
  lorien_forest: {
    sky: 0x101c18,
    midWall: 0x182b22,
    pillar: 0x2a3b2a,
    floorA: 0x2d2820,
    floorB: 0x26211a,
    accent: 0x5c8f52,
    ambientGlow: 0x9ae67e,
  },
  mirkwood: {
    sky: 0x111321,
    midWall: 0x1b2033,
    pillar: 0x262c3d,
    floorA: 0x28242b,
    floorB: 0x211e24,
    accent: 0x5d6e96,
    ambientGlow: 0x7aa2f7,
  },
  thunder_ruins: {
    sky: 0x171826,
    midWall: 0x252638,
    pillar: 0x3b3b4f,
    floorA: 0x2e2b27,
    floorB: 0x262421,
    accent: 0xd4b653,
    ambientGlow: 0xffe478,
  },
  poison_ruins: {
    sky: 0x161121,
    midWall: 0x241a33,
    pillar: 0x362447,
    floorA: 0x29212c,
    floorB: 0x221b24,
    accent: 0x8e56c9,
    ambientGlow: 0xa6ff5c,
  },
  frost_forest: {
    sky: 0x101b29,
    midWall: 0x1a2d42,
    pillar: 0x304b69,
    floorA: 0x2c3642,
    floorB: 0x242e38,
    accent: 0x72c8f7,
    ambientGlow: 0xa8e8ff,
  },
  grakqarak: {
    sky: 0x1f1414,
    midWall: 0x301d1a,
    pillar: 0x452922,
    floorA: 0x33251e,
    floorB: 0x2b1f19,
    accent: 0xc97b3e,
    ambientGlow: 0xffa952,
  },
  blazing_forest: {
    sky: 0x240d0e,
    midWall: 0x3b1514,
    pillar: 0x4d1e18,
    floorA: 0x361f1a,
    floorB: 0x2c1814,
    accent: 0xff5a2b,
    ambientGlow: 0xff7b36,
  },
  shadow_ruins: {
    sky: 0x0d0e17,
    midWall: 0x171826,
    pillar: 0x252638,
    floorA: 0x201e26,
    floorB: 0x19171f,
    accent: 0x5c7cfa,
    ambientGlow: 0x5ce1e6,
  },
  sky_tower: {
    sky: 0x16243d,
    midWall: 0x263c63,
    pillar: 0x455c82,
    floorA: 0x3b4454,
    floorB: 0x303847,
    accent: 0x8cc8ff,
    ambientGlow: 0xfff0b3,
  },
  sky_dark: {
    sky: 0x101324,
    midWall: 0x1c213d,
    pillar: 0x2e3459,
    floorA: 0x262838,
    floorB: 0x1e202e,
    accent: 0x8c70ff,
    ambientGlow: 0xb8a3ff,
  },
  sky_palace: {
    sky: 0x1d2742,
    midWall: 0x303e66,
    pillar: 0x5c688f,
    floorA: 0x424457,
    floorB: 0x36384a,
    accent: 0xffd970,
    ambientGlow: 0xfff5b8,
  },
  behemoth_deck: {
    sky: 0x122638,
    midWall: 0x1c3a52,
    pillar: 0x33536b,
    floorA: 0x38322b,
    floorB: 0x2e2923,
    accent: 0x5ec8e8,
    ambientGlow: 0x99eeff,
  },
  behemoth_spine: {
    sky: 0x1a1229,
    midWall: 0x2c1b45,
    pillar: 0x442966,
    floorA: 0x2e2038,
    floorB: 0x25192e,
    accent: 0xb366ff,
    ambientGlow: 0x7df9ff,
  },
  underfoot_crypt: {
    sky: 0x110e1a,
    midWall: 0x1f192e,
    pillar: 0x332b47,
    floorA: 0x26212e,
    floorB: 0x1e1a26,
    accent: 0x8a63d2,
    ambientGlow: 0xc299ff,
  },
  underfoot_lava: {
    sky: 0x260c0c,
    midWall: 0x401412,
    pillar: 0x592018,
    floorA: 0x361c18,
    floorB: 0x2b1512,
    accent: 0xff6229,
    ambientGlow: 0xffa64d,
  },
  snow_mountain: {
    sky: 0x132233,
    midWall: 0x203852,
    pillar: 0x3a5b7d,
    floorA: 0x3a4859,
    floorB: 0x313e4d,
    accent: 0x9ce3ff,
    ambientGlow: 0xe6f8ff,
  },
  snow_palace: {
    sky: 0x0e1d36,
    midWall: 0x18345c,
    pillar: 0x2f5a8f,
    floorA: 0x334761,
    floorB: 0x2a3c52,
    accent: 0x70d9ff,
    ambientGlow: 0xd4f6ff,
  },
  north_myre: {
    sky: 0x17111c,
    midWall: 0x291c30,
    pillar: 0x3d2a45,
    floorA: 0x2e242c,
    floorB: 0x251d24,
    accent: 0xc45c9b,
    ambientGlow: 0xff8ad4,
  },
  ancient_ruin: {
    sky: 0x1e1712,
    midWall: 0x33261b,
    pillar: 0x4f3a27,
    floorA: 0x362d24,
    floorB: 0x2c241d,
    accent: 0xe8b84b,
    ambientGlow: 0xffe48a,
  },
  ancient_vilmark: {
    sky: 0x1f1210,
    midWall: 0x361d19,
    pillar: 0x522a22,
    floorA: 0x302421,
    floorB: 0x261d1a,
    accent: 0xff7038,
    ambientGlow: 0xffb05c,
  },
  ancient_cavern: {
    sky: 0x170f1a,
    midWall: 0x2b192e,
    pillar: 0x422645,
    floorA: 0x2d212b,
    floorB: 0x241a22,
    accent: 0xd9487b,
    ambientGlow: 0xff75a8,
  },
  death_tower: {
    sky: 0x0f0c14,
    midWall: 0x1c1424,
    pillar: 0x33213d,
    floorA: 0x241d29,
    floorB: 0x1c1621,
    accent: 0xd4425c,
    ambientGlow: 0xff6b84,
  },
  ghent_city: {
    sky: 0x1e2536,
    midWall: 0x333c52,
    pillar: 0x545d70,
    floorA: 0x3b3834,
    floorB: 0x302e2a,
    accent: 0xe69f3c,
    ambientGlow: 0xffd278,
  },
  ghent_night: {
    sky: 0x0d1221,
    midWall: 0x182138,
    pillar: 0x2b3652,
    floorA: 0x242630,
    floorB: 0x1c1e26,
    accent: 0xff6638,
    ambientGlow: 0xffa05c,
  },
  oceanic_train: {
    sky: 0x0f2438,
    midWall: 0x193d59,
    pillar: 0x305e7d,
    floorA: 0x33363d,
    floorB: 0x292b30,
    accent: 0x52d4ff,
    ambientGlow: 0xa6f0ff,
  },
  time_gate: {
    sky: 0x180f2e,
    midWall: 0x2b194f,
    pillar: 0x452978,
    floorA: 0x2b213b,
    floorB: 0x221a30,
    accent: 0xc270ff,
    ambientGlow: 0x80f2ff,
  },
  power_station: {
    sky: 0x1c1317,
    midWall: 0x301f24,
    pillar: 0x4d3034,
    floorA: 0x2c292e,
    floorB: 0x222024,
    accent: 0xff702b,
    ambientGlow: 0xffe45e,
  },
  otherverse_rift: {
    sky: 0x140a1f,
    midWall: 0x26123b,
    pillar: 0x3f1e61,
    floorA: 0x241a33,
    floorB: 0x1b1326,
    accent: 0xff4da6,
    ambientGlow: 0x70f8ff,
  },
  anton_smoke: {
    sky: 0x1a0e0e,
    midWall: 0x2e1817,
    pillar: 0x4a2621,
    floorA: 0x291c1a,
    floorB: 0x1f1514,
    accent: 0xff5a36,
    ambientGlow: 0xff9a42,
  },
  anton_volcano: {
    sky: 0x240808,
    midWall: 0x42100d,
    pillar: 0x631b12,
    floorA: 0x361612,
    floorB: 0x29100d,
    accent: 0xff3b24,
    ambientGlow: 0xffc43d,
  },
  anton_energy: {
    sky: 0x1a1221,
    midWall: 0x2e1c38,
    pillar: 0x4a2c59,
    floorA: 0x2a1f30,
    floorB: 0x211826,
    accent: 0xff6b42,
    ambientGlow: 0xffe46b,
  },
  anton_heart: {
    sky: 0x29070e,
    midWall: 0x4a0d18,
    pillar: 0x701624,
    floorA: 0x381118,
    floorB: 0x2b0d12,
    accent: 0xff2b4c,
    ambientGlow: 0xff94a6,
  },
  despair_spire: {
    sky: 0x120914,
    midWall: 0x241024,
    pillar: 0x421a3b,
    floorA: 0x261a24,
    floorB: 0x1c121b,
    accent: 0xff5470,
    ambientGlow: 0xffd166,
  },
  fengzhen_arena: {
    sky: 0x1c1712,
    midWall: 0x33271a,
    pillar: 0x543e26,
    floorA: 0x382c1e,
    floorB: 0x2e2318,
    accent: 0xf4c553,
    ambientGlow: 0xffe999,
  },
};

// The painted floor is not the collision border. Anchors are measured on the
// 1280 × 720 backplates, before camera translation, for non-interactive dressing.
const FLOOR_LINE:Readonly<Record<string,number>>={
  'lorien-path':338,'lorien-camp':342,'lorien-boss':308,
  mirkwood:314,thunder_ruins:312,poison_ruins:329,frost_forest:302,grakqarak:288,
  blazing_forest:341,shadow_ruins:342,sky_tower:292,sky_palace:310,sky_dark:286,
  behemoth_deck:310,behemoth_spine:249,underfoot_crypt:262,underfoot_lava:290,
  snow_mountain:308,snow_palace:277,north_myre:275,ghent_city:301,ghent_night:322,
  oceanic_train:321,power_station:280,time_gate:270,otherverse_rift:320,
  ancient_cavern:292,ancient_ruin:329,ancient_vilmark:324,
  anton_smoke:332,anton_volcano:271,anton_energy:287,anton_heart:343,
};

const DOOR_STYLE_NORMAL = new TextStyle({
  fontFamily: 'system-ui, sans-serif',
  fontSize: 12,
  fontWeight: 'bold',
  fill: '#8CF0FF',
  dropShadow: { color: '#000', blur: 4, distance: 1, alpha: 1 },
});

const DOOR_STYLE_ROUTE = new TextStyle({
  fontFamily:'system-ui, sans-serif',fontSize:14,fontWeight:'bold',fill:'#ffe097',
  stroke:{color:'#241519',width:3},
});
const DOOR_STYLE_BOSS = new TextStyle({
  fontFamily: 'system-ui, sans-serif',
  fontSize: 12,
  fontWeight: 'bold',
  fill: '#FF8F9E',
  dropShadow: { color: '#000', blur: 4, distance: 1, alpha: 1 },
});

export class DungeonStageRenderer {
  public readonly root = new Container();
  /** F24: Independent distant-skyline far parallax layer (0.20x scroll factor). */
  private readonly farLayer = new Graphics();
  private readonly bgGfx = new Graphics();
  private readonly doorGfx = new Graphics();
  private readonly doorLabels = new Container();
  private forest: Sprite | null = null;
  private backdropX = 0;
  private art?: WorldArt;
  private readonly landmarks = new Container();
  private readonly gateArt = new Map<string,Sprite>();
  private readonly gates = new Container();
  private roomKey = '';
  private forward?:string;
  private farThemeKey = '';
  private readonly motes = new Graphics();
  /** P1-06: Reusable keyed Text pool — ZERO per-frame Text / TextStyle allocations! */
  private readonly doorLabelPool = new Map<string, Text>();
  private lastTheme = '';

  constructor() {
    this.root.addChild(this.bgGfx, this.farLayer, this.motes, this.doorGfx, this.doorLabels);
  }

  public setWorldArt(art: WorldArt): void {
    this.art=art;
    this.forest=new Sprite();
    // R14: Place forest (0.55x mid backdrop) BELOW the feathered atmospheric farLayer (0.20x upper horizon band)
    // so distant skyline silhouettes remain visibly observable across all 34 opaque scene textures!
    this.root.addChildAt(this.forest,1);
    this.root.addChildAt(this.landmarks,3);
    this.root.addChildAt(this.gates,4);
  }

  private redrawFarSkyline(theme: string, worldW: number): void {
    const pal = THEME_PALETTES[theme] ?? THEME_PALETTES.lorien_forest;
    const span = Math.max(worldW, WORLD_WIDTH) + 420;
    this.farLayer.clear();
    // Keep the painted horizon intact. Thin veils and drifting glints supply distant parallax.
    for(let i=0;i<32;i++){
      this.farLayer.rect(-200,i*4,span,4).fill({color:pal.sky,alpha:.48*(1-i/32)**2});
    }
    for(let i=0;i<42;i++){
      const x=(i*367)%span-150,y=12+i*47%129;
      this.farLayer.ellipse(x,y,44+i%6*19,3+i%5).fill({color:pal.ambientGlow,alpha:.025});
      this.farLayer.star(x,y,4,1.4+i%4,.65).fill({color:pal.ambientGlow,alpha:.44});
    }
  }

  private dressRoom(d: DungeonDefinition, room: DungeonRoomDef, worldW:number): void {
    const art=this.art;
    if(!art || !this.forest)return;
    const key=d.id+'/'+room.coord+'/'+worldW;
    if(this.roomKey===key)return;
    this.roomKey=key;
    this.forward=bossRoute(d,room.coord)[0];
    const scene=stageKey(d,room);
    const tex=art.scenes.get(scene);
    if(!tex)throw Error('缺少房间布景 '+key+' / '+scene);
    this.forest.texture=tex;
    const frame=midBackdropFrame(worldW,FLOOR_LINE[scene]??WALKABLE_Y_MIN+12);
    this.forest.scale.set(frame.scale);
    this.backdropX=frame.x;
    this.forest.position.set(frame.x,frame.y);
    this.forest.tint=room.patrol?.formation==='cache'?0xffe4bd:room.patrol?.formation==='relay'?0xe2e2ff:0xffffff;
    for(const object of this.landmarks.removeChildren())object.destroy();
    // Self-contained arenas have a painted focal point and no campaign gates.
    if(scene==='kiln-road'||scene==='death_tower'||scene==='despair_spire'||scene==='fengzhen_arena')return;
    const {floor}=frame;
    const shadows=this.landmarks.addChild(new Graphics());
    const ground=(obj:Sprite,x:number,y:number,airborne:boolean)=>{
      const radius=Math.max(8,Math.abs(obj.width)*.4);
      shadows.ellipse(x,y,radius*1.2,5).fill({color:0x140d17,alpha:airborne?.14:.28});
      if(!airborne)shadows.ellipse(x,y-1,radius,3).fill({color:0x110d18,alpha:.42});
      obj.position.set(x,y-(airborne?76:0));
    };
    const seed=Array.from(key).reduce((hash,c)=>(Math.imul(hash,31)+c.charCodeAt(0))>>>0,7);
    const boss=room.type==='boss',shrine=!!room.fairyType;
    const mechanical=/ghent|train|power|vilmark|anton/.test(scene);
    const ancient=/ruin|underfoot|rift|time_gate|cavern/.test(scene);
    const cold=/snow|frost/.test(scene);
    const set=boss?(mechanical?['drone','altar']:ancient?['obelisk','throne']:['banner','throne']):
      shrine?['obelisk','shrine']:room.type==='entry'?[ancient?'arch':'banner','cart']:
      mechanical?['supply','crates']:cold?['totem-light','supply']:ancient?['obelisk','altar']:['crates','supply'];
    set.forEach((id,i)=>{
      const obj=new Sprite(art.objects.get(id));
      obj.anchor.set(.5,1);obj.height=(boss?96:shrine?78:51)+(seed>>i*3&15);
      obj.scale.x=obj.scale.y*((seed>>i)&1?-1:1);
      ground(obj,i?worldW-158-(seed%96):132+(seed%125),floor+4+i*6,id==='drone');
      obj.tint=cold?0xaccfff:mechanical?0xffc78c:ancient?0xc1a7ee:0xd9d7bf;
      obj.alpha=.88;
      this.landmarks.addChild(obj);
    });
    if(boss||room.type==='entry'){
      const crest=new Sprite(art.objects.get(boss?'arch':ancient?'totem-light':mechanical?'drone':'banner'));
      crest.anchor.set(.5,1);
      crest.height=boss?146:72;crest.scale.x=crest.scale.y;
      crest.alpha=.78;crest.tint=cold?0x9ccfee:ancient?0xad9dcc:0xf3cf95;
      const gateX=room.doors.includes('north')?worldW*.36:worldW*.5;
      ground(crest,boss?gateX:worldW*.65,floor+2,!boss&&mechanical&&!ancient);
      this.landmarks.addChildAt(crest,1);
    }
  }

  public sync(
    dungeon: DungeonDefinition,
    room: DungeonRoomDef,
    isCleared: boolean,
    tick: number,
    geom?: RoomGeometry,
    cameraOffsets?: CameraLayerOffsets,
  ): void {
    const worldW = geom?.worldWidth ?? WORLD_WIDTH;
    const walkXMax = geom?.walkXMax ?? WALKABLE_X_MAX;
    const doors = geom?.doors ?? DOOR_ZONES;
    this.dressRoom(dungeon,room,worldW);
    if (!this.art && (this.lastTheme !== `${dungeon.theme}:${worldW}`)) {
      this.lastTheme = `${dungeon.theme}:${worldW}`;
      this.redrawBackdrop(dungeon.theme, worldW, walkXMax);
    }
    const backdrop=stageKey(dungeon,room);
    const farKey = `${backdrop}:${worldW}`;
    if (this.farThemeKey !== farKey) {
      this.farThemeKey = farKey;
      this.redrawFarSkyline(backdrop, worldW);
    }
    // F24: True 3-layer parallax — independent far (0.20x), mid (0.55x), and world (1.00x) scroll layers!
    this.farLayer.x = cameraOffsets ? cameraOffsets.farOffsetX - cameraOffsets.worldOffsetX : 0;
    if (this.forest && cameraOffsets) {
      const parallaxDelta = cameraOffsets.midOffsetX - cameraOffsets.worldOffsetX;
      this.forest.x = this.backdropX + parallaxDelta;
    }

    // The background sprite is shared by every scene. Only the first kiln room
    // should use its ember emitter instead of the regional weather effect.
    const kiln = stageKey(dungeon,room)==='kiln-road';
    this.bgGfx.visible = !this.forest;
    this.motes.clear();
    const snow=/snow|frost/.test(backdrop);
    const sparks=/lava|blazing|power|anton|vilmark/.test(backdrop);
    const stars=/time_gate|otherverse|sky_/.test(backdrop);
    if(!kiln&&(snow||sparks||stars)){
      for(let i=0;i<(snow?44:26);i++){
        const t=(tick+i*89)%260,u=t/260,alpha=Math.sin(u*Math.PI);
        const x=(i*313+(snow?t*.31:Math.sin(t*.047+i)*9)+worldW)%worldW;
        const y=snow?t*2.46:sparks?280-t*.96:50+i*23%154;
        if(sparks)this.motes.moveTo(x,y+7).lineTo(x+1,y).stroke({color:0xffb75a,width:1.5,alpha:.55*alpha});
        else this.motes.circle(x,y,stars?1.7:i%2?1:2).fill({color:snow?0xffffff:0xacebff,alpha:.78*alpha});
      }
    }
    if (kiln) {
      for (let i = 0; i < 11; i++) {
        const t = (tick + i * 37) % 240;
        const x = 132 + i * 69 + t * 0.14 + Math.sin(t * 0.037 + i) * 9;
        this.motes.circle(x, 80 + (i * 41) % 185 + t * 0.21, i % 3 === 0 ? 1.7 : 1)
          .fill({ color: 0xffdf92, alpha: Math.sin(t * Math.PI / 240) * 0.72 });
      }
    }
    // Redraw 4-way doors (locked grate vs glowing blue Tidemark portal!)
    this.doorGfx.clear();
    const visibleDirs = new Set<string>();

    const pulse = 0.65 + Math.sin(tick * 0.14) * 0.3;
    for(const gate of this.gateArt.values())gate.visible=false;
    for (const dir of room.doors) {
      const z = doors[dir];
      const nextCoord = resolveNeighborCoord(room.coord, dir);
      const nextRoom = dungeon.rooms.find((r) => r.coord === nextCoord);
      const leadsToBoss = nextRoom?.type === 'boss';
      const main=dir===this.forward;
      const cache=nextRoom?.patrol?.formation==='cache';
      if(this.art && (isCleared || !(dungeon.id==='lorien_1' && room.coord==='0_0'))){
        let gate=this.gateArt.get(dir);
        if(!gate){gate=new Sprite();gate.anchor.set(.5,1);this.gateArt.set(dir,gate);this.gates.addChild(gate);}
        gate.visible=true;gate.texture=this.art.objects.get(isCleared?'portal':'arch')!;
        gate.height=isCleared?140:88;
        gate.scale.x=gate.scale.y;
        gate.position.set(z.x,z.y+17);
        gate.tint=isCleared?(leadsToBoss?0xffa49a:main?0xffda80:0xffffff):0xa6a6a0;
      }

      if (isCleared) {
        const portalColor = leadsToBoss ? 0xff455b : main ? 0xffda71 : 0x38cfff;
        const rx=z.w/2, ry=z.h/2;
        // Ground light marks the crossing lane, including the wider depth
        // tolerance of the side doors. The portal itself stays upright.
        this.doorGfx.ellipse(z.x,z.y,rx,ry).fill({color:portalColor,alpha:.06+.06*pulse})
          .stroke({color:portalColor,width:1.6,alpha:.4+.32*pulse});
        for(let i=0;i<9;i++){
          const age=(tick+i*13)%88/88;
          this.doorGfx.star(z.x+Math.sin(i*13+age*3)*48,z.y-age*114,4,2+age*2,1)
            .fill({color:portalColor,alpha:1-age});
        }
        this.doorGfx.ellipse(z.x,z.y+6,50,11).stroke({color:portalColor,width:2.5,alpha:pulse});
        const arrow = dir === 'east' ? '▶' : dir === 'west' ? '◀' : dir === 'north' ? '▲' : '▼';
        const nextText = leadsToBoss ? `${arrow} 领主` :
          nextRoom?.side ? arrow+' '+nextRoom.side.name : cache ? arrow+' 密库' :
          main ? arrow+' '+(nextRoom?.patrol?.name??'前进') : nextRoom?.fairyType?arrow+' 神坛':arrow+' 折返';
        const targetStyle = leadsToBoss ? DOOR_STYLE_BOSS : main ? DOOR_STYLE_ROUTE : DOOR_STYLE_NORMAL;
        let lbl = this.doorLabelPool.get(dir);
        if (!lbl) {
          lbl = new Text({ text: nextText, style: targetStyle });
          lbl.anchor.set(0.5);
          this.doorLabels.addChild(lbl);
          this.doorLabelPool.set(dir, lbl);
        } else {
          if (lbl.text !== nextText) lbl.text = nextText;
          if (lbl.style !== targetStyle) lbl.style = targetStyle;
        }
        const labelX=Math.max(lbl.width/2+6,Math.min(worldW-lbl.width/2-6,z.x));
        const labelY=z.y+27;
        this.doorGfx.roundRect(labelX-lbl.width/2-6,labelY-11,lbl.width+12,22,5)
          .fill({color:0x100e18,alpha:.9}).stroke({color:portalColor,width:1,alpha:.84});
        lbl.position.set(labelX,labelY);
        lbl.visible = true;
        visibleDirs.add(dir);
      } else if (!this.art) {
        this.doorGfx
          .roundRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h, 4)
          .fill({ color: 0x1a151c, alpha: 0.72 })
          .stroke({ color: 0x5c4b3b, width: 2 });
      }
    }

    for (const [dir, lbl] of this.doorLabelPool.entries()) {
      if (!visibleDirs.has(dir)) {
        lbl.visible = false;
      }
    }
  }

  /** P1-05: Destroy all pooled Text nodes and Graphics on viewport teardown. */
  public destroy(): void {
    for (const lbl of this.doorLabelPool.values()) {
      lbl.destroy();
    }
    this.doorLabelPool.clear();
    if (!this.root.destroyed) {
      this.root.destroy({ children: true });
    }
  }

  private redrawBackdrop(theme: string, worldW = WORLD_WIDTH, walkXMax = WALKABLE_X_MAX): void {
    const pal = THEME_PALETTES[theme] ?? THEME_PALETTES.lorien_forest;
    const g = this.bgGfx;
    g.clear();

    // Upper Forest / Ruins Wall
    g.rect(0, 0, worldW, WALKABLE_Y_MIN).fill(pal.sky);
    g.rect(0, 125, worldW, WALKABLE_Y_MIN - 125).fill(pal.midWall);
    g.rect(0, WALKABLE_Y_MIN - 6, worldW, 6).fill(pal.accent);

    // Ancient Tidemark trees / ruined stone obelisks
    for (let x = 90; x < worldW; x += 180) {
      g.rect(x - 20, 16, 40, WALKABLE_Y_MIN - 20).fill(pal.pillar);
      g.circle(x, 42, 54).fill({ color: pal.accent, alpha: 0.14 });
      g.circle(x + 65, 130, 38).fill({ color: pal.ambientGlow, alpha: 0.08 });
    }

    // Walkable 2.5D Ground Lane with Y-depth horizontal bands
    g.rect(0, WALKABLE_Y_MIN, worldW, WALKABLE_Y_MAX - WALKABLE_Y_MIN).fill(pal.floorA);
    const step = 34;
    for (let y = WALKABLE_Y_MIN; y < WALKABLE_Y_MAX; y += step) {
      const col = ((y - WALKABLE_Y_MIN) / step) % 2 === 0 ? pal.floorA : pal.floorB;
      g.rect(0, y, worldW, Math.min(step, WALKABLE_Y_MAX - y)).fill(col);
      g.moveTo(0, y).lineTo(worldW, y).stroke({ color: 0x0f0c10, width: 1, alpha: 0.45 });
    }

    // Side Curbs & Lower HUD Apron
    g.rect(WALKABLE_X_MIN - 6, WALKABLE_Y_MIN, 6, WALKABLE_Y_MAX - WALKABLE_Y_MIN).fill(pal.pillar);
    g.rect(walkXMax, WALKABLE_Y_MIN, 6, WALKABLE_Y_MAX - WALKABLE_Y_MIN).fill(pal.pillar);
    g.rect(0, WALKABLE_Y_MAX, worldW, WORLD_HEIGHT - WALKABLE_Y_MAX).fill(0x0f0b11);
    g.rect(0, WALKABLE_Y_MAX, worldW, 3).fill(pal.accent);
  }
}
