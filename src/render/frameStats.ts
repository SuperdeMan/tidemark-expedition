// Raw display times, independent of the fixed 60 Hz gameplay clock.
// Reuse storage and sample percentiles at most four times per second.
export class FrameStats {
  private readonly times=new Float64Array(600);
  private readonly sorted=new Float64Array(600);
  private cursor=0;
  private count=0;
  private clock=0;
  private updated=-Infinity;
  private previousWork=0;
  private lastCallback?:number;
  private last={fps:60,p95Ms:16.6,p99Ms:16.6};
  readonly stalls:{tick:number;frame:number;callback:number;work:number;hidden:boolean;waiting:boolean}[]=[];
  worst=0;
  slow=0;
  mark(ms:number,now:number,tick:number,hidden:boolean,waiting=false){
    this.times[this.cursor]=ms;
    this.cursor=(this.cursor+1)%this.times.length;
    this.count=Math.min(this.count+1,this.times.length);
    this.clock+=ms;
    this.worst=Math.max(this.worst,ms);
    if(ms>=1000/30)this.slow++;
    if(ms>=50){
      this.stalls.push({tick,frame:ms,callback:now-(this.lastCallback??now),work:this.previousWork,hidden,waiting});
      if(this.stalls.length>12)this.stalls.shift();
    }
    this.lastCallback=now;
  }
  end(now:number){
    this.previousWork=now-(this.lastCallback??now);
  }
  summary(){
    if(!this.count||this.clock-this.updated<250)return this.last;
    this.updated=this.clock;
    const slice=this.sorted.subarray(0,this.count);
    slice.set(this.times.subarray(0,this.count));
    slice.sort();
    const mean=slice.reduce((total,n)=>total+n,0)/this.count;
    const percentile=(q:number)=>Math.round(10*slice[Math.ceil(this.count*q)-1])/10;
    this.last={fps:Math.max(1,Math.round(1000/Math.max(.5,mean))),p95Ms:percentile(.95),p99Ms:percentile(.99)};
    return this.last;
  }
}
