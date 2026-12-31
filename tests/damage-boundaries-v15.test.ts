import {it,expect} from 'vitest';
import {calculateDamage,type DamageCalculationInput} from '@core/damage';

// A separate rational oracle for §2.2. It never evaluates the production multipliers.
// Floor the main line first, then each additional line, including the elemental second pass.
function floorProduct(factors:[number,number][]) {
  let num=1n,den=1n;
  for(const [n,d] of factors){num*=BigInt(n);den*=BigInt(d);}
  return Number(num/den);
}

const modes=['physical_percent','magical_percent','physical_fixed','magical_fixed'] as const;
for(const mode of modes) {
  for(let mask=0;mask<16;mask++) {
    const counter=!!(mask&1),crit=!!(mask&2),debuff=!!(mask&4),tiny=!!(mask&8);
    it('rational damage, '+mode+' counter='+counter+' crit='+crit+' control='+debuff+' tiny='+tiny,()=>{
      const physical=mode.startsWith('physical'),fixed=mode.endsWith('fixed');
      const input:DamageCalculationInput={
        damageMode:mode, attackerLevel:85,str:tiny?0:1337,int:tiny?0:2031,
        basePhysAtk:tiny?2:1143,baseMagAtk:tiny?3:1309,indepAtk:tiny?1000:1380,
        skillFixedValue:tiny?2:33281,skillPercent:tiny?100:2763,weaponMasteryPct:19,
        skillAttackMultipliers:[.35,.2],attackerElemStats:{fire:tiny?-265:132,ice:0,dark:0,light:0},
        targetElemResists:{fire:22,ice:0,dark:0,light:0},appliedElements:['fire'],
        targetDefense:tiny?0:68251,flatDefPen:251,pctDefPen:20,
        primaryYellowsPct:[10,27,11],extraYellowsPct:[2,5],
        forceCrit:crit,critRatePct:0,primaryCritDmgsPct:[11,17,9],extraCritDmgsPct:[5,20],
        isCounter:counter,halgiCounterBaseAtkBonusPct:40,
        isBackAttack:crit,backAttackBonusPct:7,isGroggy:debuff,
        isTargetPetrified:debuff&&physical,isTargetSleeping:debuff&&!physical,finalDamageAdditivePct:9,
        whiteDamageEntries:[{valuePct:1,element:'inherit',label:'one'},
          {valuePct:15,element:'fire',label:'fire'},{valuePct:30,element:'inherit',label:'extra'}],
      };
      const factors:[number,number][]=[
        [tiny?250:physical?1587:2281,250], [135*120,10000],
        [tiny?1:3,2], tiny?[1,1]:[17000,71400], [134,100], [109,100],
      ];
      if(fixed)factors.push([input.skillFixedValue*input.indepAtk,1000]);
      else factors.push([(physical?input.basePhysAtk:input.baseMagAtk)*input.skillPercent*119,10000]);
      if(counter)factors.push([140*125,10000]);
      if(crit || (!physical&&debuff))factors.push([3*142,200]);
      if(crit)factors.push([107,100]);
      if(debuff)factors.push([5,4],physical?[3,4]:[13,10]);
      const main=Math.max(1,floorProduct(factors));
      const lines=[Math.floor(main/100),Math.floor(main*15*(tiny?1:3)/200),Math.floor(main*30/100)];
      const result=calculateDamage(input);
      expect(result.mainDamage).toBe(main);
      expect(result.whiteHits.map(h=>h.damage)).toEqual(lines);
      expect(result.totalDamage).toBe(main+lines.reduce((a,b)=>a+b,0));
    });
  }
}
