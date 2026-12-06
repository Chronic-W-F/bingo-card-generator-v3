"use client";
import {useEffect,useState} from "react";
import {isPattern,type Pattern,type CallSnapshot} from "./liveCalls";
type Status = "checking" | "connected" | "manual" | "reconnecting";

export function useLiveCalls(packId:string) {
  const [status,setStatus]=useState<Status>("checking");
  const [called,setCalled]=useState<string[]>([]);
  const [winnerIds,setWinnerIds]=useState<string[]>([]);
  const [retiredIds,setRetiredIds]=useState<string[]>([]);
  const [endedAt,setEndedAt]=useState<number|null>(null);
  const [pattern,setPattern]=useState<Pattern>("blackout");
  const [winnerNames,setWinnerNames]=useState<Record<string,string>>({});
  useEffect(()=>{
    setStatus("checking");
    setCalled([]);
    setEndedAt(null);
    setRetiredIds([]);
    setWinnerIds([]);
    setWinnerNames({});
    setPattern("blackout");
    if(!packId) return;
    let disposed=false, inFlight=false, manual=false, latest=-1;
    let timer:ReturnType<typeof setTimeout> | undefined;
    const visible=()=>document.visibilityState==="visible";
    async function poll(){
      if(disposed || inFlight || manual || !visible()) return;
      if(timer) clearTimeout(timer);
      inFlight=true;
      try{
        const response=await fetch(`/api/packs/${encodeURIComponent(packId)}/calls`,{signal:AbortSignal.timeout(8000)});
        if(disposed) return;
        if(response.status===404){manual=true;setStatus("manual");return;}
        if(!response.ok) throw Error();
        const next:CallSnapshot=await response.json();
        if(disposed) return;
        if(!next.enabled){manual=true;setStatus("manual");return;}
        if(next.revision>=latest && Array.isArray(next.called)){
          latest=next.revision;
          setCalled(next.called);
          setEndedAt(next.endedAt || null);
          setRetiredIds(Array.isArray(next.retiredIds)?next.retiredIds:[]);
          setWinnerIds(Array.isArray(next.winnerIds)?next.winnerIds:[]);
          setWinnerNames(next.winnerNames || {});
          setPattern(isPattern(next.pattern)?next.pattern:"blackout");
        }
        setStatus("connected");
      } catch {
        if(!disposed) setStatus("reconnecting");
      } finally {
        inFlight=false;
        if(!disposed && !manual && visible()) timer=setTimeout(poll,4500);
      }
    }
    function onVisibility(){if(document.visibilityState==="visible") void poll();else if(timer)clearTimeout(timer);}
    document.addEventListener("visibilitychange",onVisibility);
    void poll();
    return ()=>{disposed=true;if(timer)clearTimeout(timer);document.removeEventListener("visibilitychange",onVisibility);};
  },[packId]);
  return {status,called,winnerIds,winnerNames,pattern,endedAt,retiredIds};
}
