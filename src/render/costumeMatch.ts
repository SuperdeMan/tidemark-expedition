import type { ArtJob } from './worldLooks';

// Pairs of source and target swatches sampled from the extended poses and
// the corresponding actors/stances. Each ramp is local in RGB space: leather,
// skin, trim and hair need different corrections even at similar brightness.
const swatches: Partial<Record<ArtJob, readonly (readonly [number, number])[]>> = {
  nen_master: [
    [0x142c24,0x213c31],[0x224c32,0x305744],[0x356e45,0x508664],[0x57954d,0x6ca47b],
    [0x372621,0x432a1e],[0x91653b,0xa97739],[0xcc9a67,0xe3ae54],[0xece8da,0xf8e9bf],
  ],
  spitfire: [
    [0x3e2c2c,0x423431],[0x493b3c,0x554641],[0x584c4e,0x69544b],[0x77221d,0x69231e],
    [0xd44517,0xdb6c21],[0xede3d7,0xffe6bf],[0x9e8b80,0xa48870],
  ],
  mechanic: [
    [0x134855,0x205460],[0x266c71,0x338384],[0x3a3740,0x3b3836],[0x8f8891,0x9a8f84],
    [0xcbbab1,0xdbbfaa],[0xe8ded9,0xf6e7d6],[0x936c55,0x9c693e],
  ],
  crusader: [
    [0x131330,0x101739],[0x292e68,0x272c59],[0x514757,0x453838],
    [0xa38e79,0x996d44],[0xd5b98c,0xe7b971],[0xeedcbd,0xffefce],[0xd7a451,0xe89e42],
  ],
  exorcist: [
    [0x3a2c31,0x412824],[0x79291e,0x79191d],[0xc5402b,0xb92b24],
    [0x975a31,0x894b26],[0xeeb379,0xdaa06a],[0xe4d7d6,0xe7cab6],
  ],
  witch: [
    [0x452a50,0x482c49],[0x2e62a5,0x2d4f97],[0x4697d7,0x447bc7],[0x774785,0x79507b],
    [0x5c3669,0x573053],[0x9f6c5c,0xb17c42],[0x7c4441,0x995d2a],[0xe8d1db,0xf9dedd],
  ],
  battle_mage: [
    [0x34121d,0x2a1b1d],[0x522225,0x412f2d],[0x5c3845,0x4c393b],[0x7a1622,0x681c1d],
    [0xb82825,0xae3028],[0xab6a3a,0xa36738],[0xf1dcc5,0xf6cfac],
  ],
  summoner: [
    [0x3f4f24,0x355139],[0x606a28,0x737235],[0x847e2b,0x9e9e40],[0x452f2b,0x47331f],
    [0xd2b697,0xe2bd93],[0xeddcc7,0xfbeace],[0x937d36,0x947444],
  ],
  avenger: [
    [0x28202c,0x2c1b25],[0x3e333f,0x3f2937],[0x4c3654,0x59344c],[0x634268,0x71396b],
    [0x8c748f,0x786d85],[0xad97a7,0x978b9e],[0xccb7c2,0xcabdc7],[0x968374,0xb98a70],
    [0x9c6e87,0x826b83],[0xe2c7d7,0xcebfce],[0x6c425b,0x594659],
  ],
  sword_master: [
    [0x251c2e,0x271c24],[0x322e47,0x312d3e],[0x424363,0x423d50],[0x5a5776,0x504a59],
    [0x45242d,0x4a2d25],[0x7c1732,0x7d202d],[0xa9253f,0xc3323b],[0xb47f53,0xc5853b],
  ],
  vagabond: [
    [0x282726,0x29241d],[0x4d5035,0x534b36],[0x6d6a42,0x736a45],[0x857c57,0x887b51],
    [0xd8b688,0xe1c19c],[0xf2dec0,0xf5e5d1],[0xabc187,0x919b68],
  ],
  demon_slayer: [
    [0x2c1923,0x281b1c],[0x3e2d34,0x44322e],[0x55434b,0x624744],[0x681825,0x71242b],
    [0x9e252a,0xa23634],[0xa0929f,0xa4857e],[0xe4a882,0xe69c69],[0xeed0b8,0xf0c29e],
  ],
  rogue: [
    [0x392335,0x492833],[0x4c2f49,0x623446],[0x581c25,0x6e2634],[0x733636,0x8c3242],
    [0x5e3865,0x773566],[0x6e4476,0x904d84],[0xb4766e,0xcc805a],[0xd6a093,0xe5aa80],
  ],
  kunoichi: [
    [0x482922,0x4d3129],[0x8d3507,0x7b390e],[0xcf4b05,0xbd5309],[0xe36d15,0xf37b06],
    [0x9e6221,0x80502c],[0xe4b277,0xdfa166],[0xf3d4af,0xf4dfc4],
  ],
  dark_knight: [
    [0x2e1621,0x2d1920],[0x372935,0x3c2d35],[0x493845,0x524145],[0x583e68,0x45313f],
    [0x644885,0x453443],[0x7757a4,0x56414e],[0x641a28,0x53152b],[0x9c2c3b,0x7f2440],
    [0x7c696a,0x8f7780],[0xa494b4,0xb6a3a9],
    [0xe343f8,0xbb5eaa],[0xaf2ebd,0x874787],[0x422a43,0x46353f],
  ],
  vanguard: [
    [0x3a1221,0x37181c],[0x721b29,0x6a2029],[0xae2733,0xad3e40],[0xd93842,0xd95045],
    [0x965536,0x884c35],[0xca8a4d,0xb76f51],[0xcab399,0xc9ada4],[0x958886,0x9d8585],
  ],
  elven_knight: [
    [0x39372f,0x3b3526],[0x4e562b,0x5d5c29],[0x7e723b,0x878646],[0x74221d,0x722d1e],
    [0xbc482f,0xb35539],[0xc89a59,0xc39667],[0xefe4d5,0xefe0cd],
  ],
  slayer_novice: [
    [0x241720,0x2d1d1b],[0x2e2c3e,0x383132],[0x403f59,0x4f424a],[0x571d1e,0x68251c],
    [0xaa1d2e,0xa82b28],[0xcd713b,0xe18a2d],[0x99522f,0xac6431],[0xdccfc8,0xe8d6c4],
  ],
};

export function hasCostumeRamp(job: ArtJob) {
  return !!swatches[job];
}

export function matchCostume(job: ArtJob, data: Uint8ClampedArray, stride: number) {
  const colors = swatches[job];
  if (!colors) return;
  // Keep local contrast by moving nearby shades together. Limit influence to
  // a small neighbourhood so isolated accents (the eyes, gems, mask) survive.
  const ramps = colors.map(([from,to]) => {
    const r=from>>16, g=(from>>8)&255, b=from&255;
    return {r,g,b,dr:(to>>16)-r,dg:((to>>8)&255)-g,db:(to&255)-b};
  });
  for (let i=0; i<data.length; i+=4) {
    if (data[i+3]<35) continue;
    const r=data[i], g=data[i+1], b=data[i+2];
    let dr=0,dg=0,db=0,mass=0;
    for (const c of ramps) {
      const dist=(r-c.r)**2+(g-c.g)**2+(b-c.b)**2;
      if (dist>=3600) continue;
      const weight=(1-dist/3600)**2;
      dr+=c.dr*weight; dg+=c.dg*weight; db+=c.db*weight; mass+=weight;
    }
    const divisor = Math.max(1,mass);
    data[i]=r+dr/divisor;
    data[i+1]=g+dg/divisor;
    data[i+2]=b+db/divisor;
    const y=Math.floor(i/4/stride)%136;
    if(job==='nen_master' && y>=87 && r>g*.95 && g>b*1.3 && g>43) {
      const t=Math.min(1,(y-87)/12);
      data[i]+=t*55;data[i+1]+=t*39;data[i+2]+=t*13;
    }
    if(job==='summoner' && g>r*.95 && g>b*1.6 && g>52 && g<175) {
      data[i]+=14;data[i+1]+=10;data[i+2]-=6;
    }
  }
  if (job==='vagabond') flowingLocks(data,stride);
}

// The original traveller wears her hair loose below the blossom pin. The
// action sprites retained the ribbons but lost the locks under the bun.
// Each entry is the pin and the free end of the hair in local cell pixels.
const locks = [
  [100,39,61,81],[103,54,59,79],[96,43,54,59],[130,65,65,51],
  [111,35,80,65],[113,65,64,83],[121,71,67,75],[140,63,68,67],
  [134,63,68,53],[94,40,58,79],[92,35,59,77],[89,35,51,66],
  [97,33,58,72],[97,35,53,65],[94,39,52,71],[58,90,28,103],
];

function flowingLocks(data: Uint8ClampedArray, stride: number) {
  const shades = [0x19101b,0x291d24,0x473337,0x37272c,0x251b22,0x20151e,0x140f1a];
  for (const [i,[x0,y0,x1,y1]] of locks.entries()) {
    const origin = (i%4)*192 + Math.floor(i/4)*136*stride;
    for (const side of [0,1,-1]) {
      const length = x0-x1 - (side===0?0:side===1?6:3);
      for (let x=0;x<length;x++) {
        const t=x/length;
        const curve = Math.sin(t*5.7+side*.4)*3;
        const mid = y0+(y1-y0)*t+curve+side*(5+10*t);
        const r = Math.max(.5,(side ? 4 : 8)*(1-t**1.7));
        for (let y=Math.round(mid-r);y<=Math.round(mid+r);++y) {
          const p=(origin + y*stride + x0-x)*4;
          if(data[p+3])continue;
          const index=Math.max(0,Math.min(6,Math.round(3+(y-mid)*3/r)));
          const c=shades[index];
          data[p]=c>>16;data[p+1]=(c>>8)&255;data[p+2]=c&255;data[p+3]=255;
        }
      }
    }
  }
}
