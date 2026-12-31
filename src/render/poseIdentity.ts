import type { ArtJob } from './worldLooks';
import type { ActionExtFrameSocket, ActionExtJobEntry } from './v34SheetLoader';
import { landmarks, type PoseLandmarks, type Portrait } from './poseLandmarks';
import { details } from './poseDetails';

const W=192,H=136,footX=96,footY=126,limit=2;
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
type Point=readonly [number,number];

// Low dash poses. Use the heel of the palm in the final projected frame.
// Keep the same hand through the swing, including when the blade is longer
// than the one carried by the default loadout.
type Wrist = readonly [number,number,number];
const lowGrips: Partial<Record<ArtJob,Record<number,Wrist>>> = {
  weapon_master:{6:[0,0,-2.83],8:[0,-3,-.29]},
  berserker:{6:[0,-4,-.42],8:[0,-4,-.44]},
  asura:{6:[0,0,-2.87],8:[0,-4,-.49]},
  soul_bender:{8:[0,-3,-.45]},
  striker:{6:[0,-3,.08]},
  elementalist:{6:[0,0,-2.62],8:[-3,-2,.18]},
  nen_master:{6:[0,0,.18]},
  mechanic:{6:[0,0,.19]},
  demon_slayer:{6:[0,-3,-.49],7:[0,-1,.06]},
  dark_knight:{6:[0,-3,-.63]},
};

export function alignLowGrips(job:ArtJob,entry:ActionExtJobEntry):ActionExtJobEntry {
  const table=lowGrips[job];
  if(!table)return entry;
  return {...entry,frames:entry.frames.map((f):ActionExtFrameSocket=>{
    const wrist=table[f.index];
    if(!wrist)return f;
    const [dx,dy,weaponAngle]=wrist;
    return {...f,grip:[f.grip[0]+dx,f.grip[1]+dy],weaponAngle};
  })};
}

// A plume or a scarf can leave a few disconnected texels outside its old
// contour. Only clear small isolated remnants. Never discard a hand.
function cleanContour(body:Uint32Array,coat:Uint32Array|undefined,origin:number,stride:number,
                       queue:Int32Array,seen:Uint8Array,hand:Point,other:Point|undefined) {
  seen.fill(0);
  const a=(footY+hand[1])*W+footX+hand[0];
  const b=other?(footY+other[1])*W+footX+other[0]:-1;
  for(let y=limit;y<H-limit;y++)for(let x=limit;x<W-limit;x++){
    const seed=y*W+x;
    if(seen[seed]||(body[origin+y*stride+x]>>>24)<35)continue;
    let count=1,protectedPart=false;
    queue[0]=seed;
    seen[seed]=1;
    for(let i=0;i<count;i++){
      const p=queue[i], left=(p%W), row=Math.floor(p/W);
      if(p===a||p===b)protectedPart=true;
      for(let v=row-1;v<=row+1;v++)for(let u=left-1;u<=left+1;u++){
        const next=v*W+u;
        if(!seen[next]&&(body[origin+v*stride+u]>>>24)>=35){
          seen[next]=1;
          queue[count++]=next;
        }
      }
    }
    if(count>110||protectedPart)continue;
    for(let i=0;i<count;i++){
      const p=queue[i],offset=origin+Math.floor(p/W)*stride+(p%W);
      body[offset]=0;
      if(coat)coat[offset]=0;
    }
  }
}

function inside(x:number,y:number,polygon:readonly number[]) {
  let result=false;
  for(let i=0,j=polygon.length-2;i<polygon.length;j=i,i+=2) {
    const ax=polygon[i],ay=polygon[i+1],bx=polygon[j],by=polygon[j+1];
    if ((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) result=!result;
  }
  return result;
}

// The actor sheet is already resident for the base pose. Lift each head in
// its native pixel grid, including the silhouette of the job's headdress.
function portrait(actor: Uint32Array, outline: Portrait, cols:number) {
  const [slot,cx,cy,...path]=outline;
  const width=W*cols, origin=(slot%cols)*W+Math.floor(slot/cols)*width*H;
  const cut=new Uint8Array(W);
  let x0=W,x1=0,y0=H,y1=0;
  for(let x=path[0]; x<=path[path.length-2]; ++x) {
    let k=2;
    while(k<path.length-2 && x>path[k]) k+=2;
    const f=(x-path[k-2])/Math.max(1,path[k]-path[k-2]);
    cut[x]=Math.round(path[k-1]*(1-f)+path[k+1]*f)+1;
    for(let y=0;y<cut[x];y++){
      const color=actor[origin+y*width+x];
      if((color>>>24)<35)continue;
      x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
    }
  }
  return {cx,cy,cut,width,origin,x0,y0,x1,y1};
}

type PoseCell={grip:Point;offHand?:Point;weaponVisible:boolean;bounds:readonly [number,number,number,number]};

// Called once per decoded pair. The palette, clothing, palms and both grip
// coordinates share the same projection. Never mutate the input manifest.
export function fitActionPoses(
  job:ArtJob, data:Uint8ClampedArray, dye:Uint8ClampedArray|undefined, actor:Uint8ClampedArray, entry:ActionExtJobEntry,
):ActionExtJobEntry {
  const design=landmarks[job];
  if(!design)return entry;
  return {...entry,frames:projectPoses(data,dye,actor,entry.frames,design,4,3,job)};
}

// Also used by the animation compiler when the extended costume is the model
// for a new regular sheet. Lift is measured at the belt and tapers to zero
// at the planted boot. Hand coordinates go through the same local transform.
export function projectPoses<T extends PoseCell>(
  data:Uint8ClampedArray, dye:Uint8ClampedArray|undefined, actor:Uint8ClampedArray, frames:readonly T[],
  design:PoseLandmarks,cols:number,referenceCols:number,job?:ArtJob,
) {
  const stride=W*cols;
  const body=new Uint32Array(data.buffer,data.byteOffset,data.length/4);
  const coat=dye && new Uint32Array(dye.buffer,dye.byteOffset,dye.length/4);
  const source=new Uint32Array(actor.buffer,actor.byteOffset,actor.length/4);
  const heads=design.heads.map(head=>portrait(source,head,referenceCols));
  const colors=new Uint32Array(W*H), clothes=new Uint32Array(W*H);
  const queue=new Int32Array(W*H),seen=new Uint8Array(W*H);
  return frames.map((f,index)=>{
    const mark=design.neck[index];
    if (!mark) return f;
    const [nx,ny,head=0,turn=0]=mark;
    const cut=heads[head];
    const origin=(index%cols)*W+Math.floor(index/cols)*H*stride;
    const cover=design.cover?.[index],clear=design.clear?.[index];
    const behind=design.back?.includes(index);
    const protectedHand=(x:number,y:number,grip:Point|undefined)=>
      grip && (x-footX-grip[0])**2+(y-footY-grip[1])**2<=32;
    const front=(x:number,y:number)=> Boolean((cover && inside(x,y,cover)) ||
      (f.weaponVisible && (protectedHand(x,y,f.grip)||protectedHand(x,y,f.offHand))));
    for(let y=0;y<H;y++){
      const offset=origin+stride*y;
      colors.set(body.subarray(offset,offset+W),W*y);
      if(coat) clothes.set(coat.subarray(offset,offset+W),W*y);
      body.fill(0,offset,offset+W);
      coat?.fill(0,offset,offset+W);
    }
    // Keep the original arm in front of the face when it passes over the neck.
    const sx=(design.width?.[index]??100)/100;
    const sy=(design.height?.[index]??100)/100;
    const rise=design.raise?.[index]??0, belt=Math.min(108,ny+22);
    const legs=sy+rise/(footY-belt);
    const projectY=(y:number)=>footY+Math.round((y-footY)*(y<belt?sy:legs)-(y<belt?rise:0));
    const adjust=(p:Point):Point=>[Math.round(p[0]*sx),projectY(footY+p[1])-footY];
    const X=footX+Math.round((nx-footX)*sx),Y=projectY(ny);
    const xMap=Array.from({length:W},(_,x)=>footX+Math.round((x-footX)/sx));
    const yMap=Array.from({length:H},(_,y)=>footY+Math.round(
      y<projectY(belt)?(y-footY+rise)/sy:(y-footY)/legs));
    const place=(x:number,y:number)=>origin+x+y*stride;
    for(let y=limit;y<H-limit;y++){
      const v=yMap[y];
      if(v<0||v>=H)continue;
      for(let x=limit;x<W-limit;x++){
        const u=xMap[x];
        if(u<0||u>=W)continue;
        const p=v*W+u;
        if(!colors[p])continue;
        if(cut) {
          const dx=u-nx,dy=v-ny;
          const old=dx<=((design.wideHat && dy<-4)?25:13) && dx>=-(design.rear??67) && dy<=1-clamp((-dx-4)*.39,0,13);
          if ((old || (clear && inside(u,v,clear))) && !front(u,v)) continue;
        }
        const pt=place(x,y);
        body[pt]=colors[p];
        if(coat)coat[pt]=clothes[p];
      }
    }
    if(cut) {
      const a=turn*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
      const {cx,cy,x0,x1,y0,y1}=cut;
      const corners=[[x0,y0],[x1,y0],[x0,y1],[x1,y1]];
      const xs=corners.map(([x,y])=>X+(x-cx)*c-(y-cy)*s);
      const ys=corners.map(([x,y])=>Y+(x-cx)*s+(y-cy)*c);
      const left=Math.max(limit,Math.floor(Math.min(...xs))-1);
      const right=Math.min(W-limit,Math.ceil(Math.max(...xs))+2);
      const top=Math.max(limit,Math.floor(Math.min(...ys))-1);
      const bottom=Math.min(H-limit,Math.ceil(Math.max(...ys))+2);
      for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
        const i=place(x,y);
        if(body[i] && (front(xMap[x],yMap[y]) || behind && y>Y+1)) continue;
        const u=Math.round((x-X)*c+(y-Y)*s);
        const v=Math.round((y-Y)*c-(x-X)*s);
        if(u+cx<x0||u+cx>x1||v+cy<y0||v+cy>=cut.cut[u+cx])continue;
        const color=source[cut.origin+u+cx+(v+cy)*cut.width];
        if((color>>>24)<35)continue;
        body[i]=color;
        if(coat)coat[i]=0;
      }
    }
    const grip=adjust(f.grip),offHand=f.offHand && adjust(f.offHand);
    if(job)for(const {pins,edge,pivot} of details[job]??[]) {
      const pin=pins[index];
      if(!pin)continue;
      const [cx,cy,degrees=0]=pin;
      const angle=degrees*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle);
      const radius=Math.ceil(Math.max(...edge.map((p,k)=>Math.abs(p-pivot[k%2])))*1.42);
      for(let y=cy-radius;y<=cy+radius;y++)for(let x=cx-radius;x<=cx+radius;x++){
        if(x<limit||y<limit||x>=W-limit||y>=H-limit)continue;
        const i=place(x,y);
        if((body[i]>>>24)<128||protectedHand(x,y,grip)||protectedHand(x,y,offHand))continue;
        const u=pivot[0]+Math.round((x-cx)*c+(y-cy)*s);
        const v=pivot[1]+Math.round((y-cy)*c-(x-cx)*s);
        if(!inside(u,v,edge))continue;
        const color=source[v*W*referenceCols+u];
        if((color>>>24)<128)continue;
        body[i]=color;
        if(coat)coat[i]=0;
      }
    }
    cleanContour(body,coat,origin,stride,queue,seen,grip,offHand);
    let l=W,t=H,r=0,b=0;
    for(let y=limit;y<H-limit;y++)for(let x=limit;x<W-limit;x++){
      const i=place(x,y);
      if((body[i]>>>24)<35)continue;
      l=Math.min(x,l);t=Math.min(y,t);r=Math.max(x+1,r);b=Math.max(y+1,b);
    }
    const bounds:typeof f.bounds=[l,t,r,b];
    return {...f,bounds,grip,offHand};
  });
}
