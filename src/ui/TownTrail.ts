import {createContext,useContext,useLayoutEffect,useState,type RefObject} from 'react';
import type {TownNavLocation} from './townRoutes';

export const TownTrail=createContext<TownNavLocation|null>(null);
type Field=string|number|boolean|undefined;
// Each back-stack entry owns a small, transient set of filters. Dropping an
// entry also releases its data. Never keep a player, DOM node or callback here.
const history=new WeakMap<TownNavLocation,Map<string,Field>>();
function fields(location:TownNavLocation) {
  let values=history.get(location);
  if(!values){values=new Map();history.set(location,values);}
  return values;
}

export function useTownField<T extends Field>(key:string,initial:T|(()=>T)){
  const entry=useContext(TownTrail);
  const [value,setValue]=useState<T>(()=>{
    const values=entry && history.get(entry);
    if(values?.has(key))return values.get(key) as T;
    return typeof initial==='function'?initial():initial;
  });
  useLayoutEffect(()=>{if(entry)fields(entry).set(key,value);},[entry,key,value]);
  return [value,setValue] as const;
}

export function useTownScroll(ref:RefObject<HTMLElement|null>,key:string){
  const entry=useContext(TownTrail);
  useLayoutEffect(()=>{
    const node=ref.current;
    if(!node||!entry)return;
    const values=fields(entry);
    const position=values.get(key);
    if(typeof position==='number')node.scrollTop=position;
    return ()=>{values.set(key,node.scrollTop);};
  },[entry,key,ref]);
}
