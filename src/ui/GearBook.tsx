import { gearName } from '@core/displayNames';
import {createContext, lazy, Suspense, useContext, useState, type ReactNode} from 'react';
import type {M1CampaignData,OwnedGearInstance,PlayerCampaignProfile,SimulationConfigData} from '@core/index';
import type {AnyGear} from './gearPresentation';

export interface SheetRequest {
  item:AnyGear;
  context?:string;
  preview?:PlayerCampaignProfile;
  upgradeFrom?:OwnedGearInstance;
  source?:()=>void;
}
type Inspect=(item:AnyGear,options?:Omit<SheetRequest,'item'>)=>void;
const Book=createContext<Inspect>(()=>{});
export const useGearBook=()=>useContext(Book);
const GearSheet=lazy(()=>import('./GearSheet'));

export function GearBook({profile,world,core,vault,children}:{
  profile:PlayerCampaignProfile; world:M1CampaignData; core:SimulationConfigData;
  vault:OwnedGearInstance[]; children:ReactNode;
}){
  const [request,setRequest]=useState<SheetRequest>();
  return <Book.Provider value={(item,options)=>setRequest({item,...options})}>
    {children}
    {request && <Suspense fallback={<div className="save-blocker">正在读取装备资料…</div>}>
      <GearSheet request={request} core={core} world={world} profile={request.preview??profile}
        vault={vault} close={()=>setRequest(undefined)}/>
    </Suspense>}
  </Book.Provider>;
}

export function GearInfoButton({item,context,children,source,preview,upgradeFrom,compact=false}:SheetRequest&{children?:ReactNode;compact?:boolean}) {
  const inspect=useGearBook();
  return <button type="button" className={compact?'info-quiet':'tide-btn info-link'}
    aria-label={'查看装备详情 · '+gearName(item)} title={'查看「'+gearName(item)+'」的属性、特效与介绍'}
    onClick={()=>inspect(item,{context,source,preview,upgradeFrom})}>{children??'详情'}</button>;
}
