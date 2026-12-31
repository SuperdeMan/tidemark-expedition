import {useEffect,useLayoutEffect,useRef} from 'react';

/** Switching from a pad to a keyboard can render the app during keydown.
 * Keep the listener in place for that first event, with the current page's handler. */
export function useMenuShortcut(handler:(event:KeyboardEvent)=>void){
  const current=useRef(handler);
  useLayoutEffect(()=>{current.current=handler;});
  useEffect(()=>{
    const listen=(event:KeyboardEvent)=>current.current(event);
    window.addEventListener('keydown',listen);
    return ()=>window.removeEventListener('keydown',listen);
  },[]);
}
