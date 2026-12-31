import { describe,it,expect } from 'vitest';
import { castingProbe,castingTypes } from '../scripts/qa/casting-probes';

describe('held weapon changes a normal X input',()=>{
  for(const mode of ['campaign','dojo'] as const) {
    it(mode+' uses each weapon’s startup and distinct hit windows',()=>{
      const starts={rod:[4],staff:[10],totem:[12],cross:[5,15]};
      for(const sub of castingTypes){
        const r=castingProbe(sub,mode,71);
        expect(r.releases.map(x=>x.start),sub).toEqual(starts[sub]);
        expect(r.releases.every(x=>x.previous<x.start && x.raw>=x.start && x.raw<=x.start+2),sub).toBe(true);
        expect(r.contacts.map(x=>x.stage),sub).toEqual(starts[sub].map((_,i)=>i));
        if(sub==='rod')expect(r.contacts[0].attackerStop).toBe(0);
      }
    });
    it(mode+' gives the wand reach, staff depth and a separate second cross contact',()=>{
      expect(castingProbe('rod',mode,270).contacts).toHaveLength(1);
      expect(castingProbe('staff',mode,270).contacts).toHaveLength(0);
      expect(castingProbe('rod',mode,130,52).contacts).toHaveLength(0);
      expect(castingProbe('staff',mode,130,52).contacts).toHaveLength(1);
      expect(castingProbe('cross',mode,140).contacts.map(x=>x.stage)).toEqual([1]);
      for(const sub of castingTypes) {
        const miss=castingProbe(sub,mode,550);
        expect(miss.releases.length).toBeGreaterThan(0);expect(miss.contacts).toHaveLength(0);
        expect(castingProbe(sub,mode,71,0,9).releases).toHaveLength(0);
      }
    });
  }
});
