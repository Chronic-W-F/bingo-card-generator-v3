"use client";
import {useEffect,useState} from "react";
import {isPattern,type Pattern,type CallSnapshot,type RoundWin} from "./liveCalls";
type Status = "checking" | "connected" | "manual" | "reconnecting";

export function useLiveCalls(packId:string,hostKey="") {
  const [status,setStatus]=useState<Status>("checking");
  const [called,setCalled]=useState<string[]>([]);
  const [winnerIds,setWinnerIds]=useState<string[]>([]);
  const [roundWins,setRoundWins]=useState<RoundWin[]|null>(null);
  const [bundleCardIds,setBundleCardIds]=useState<string[]|null>(null);
  const [retiredIds,setRetiredIds]=useState<string[]>([]);
  const [endedAt,setEndedAt]=useState<number|null>(null);
  const [pattern,setPattern]=useState<Pattern>("blackout");
  const [winnerNames,setWinnerNames]=useState<Record<string,string>>({});
  useEffect(()=>{
    setStatus("checking");
    setCalled([]);
    setEndedAt(null);
    setRetiredIds([]);
    setBundleCardIds(null);
    setRoundWins(null);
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
        const response=await fetch(`/api/packs/${encodeURIComponent(packId)}/calls${hostKey?"?fresh=1":""}`,{
          signal:AbortSignal.timeout(8000),
          ...(hostKey?{headers:{Authorization:`Bearer ${hostKey}`},cache:"no-store" as const}:{}),
        });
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
          setBundleCardIds(Array.isArray(next.bundleCardIds)?next.bundleCardIds:null);
          setRoundWins(Array.isArray(next.roundWins)?next.roundWins:null);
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
  },[packId,hostKey]);
  return {status,called,winnerIds,winnerNames,pattern,endedAt,retiredIds,roundWins,bundleCardIds};
}
