"use client";
import {useCallback,useEffect,useState} from "react";

type Player={id:string;name:string;cards:string[]};
type Lobby={open:boolean;started:boolean;players:Player[]};

export function PlayerRequests({packId,hostKey,onChange}:{packId:string;hostKey:string;onChange:()=>void}){
  const [lobby,setLobby]=useState<Lobby|null>(null);
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const url=`/api/packs/${encodeURIComponent(packId)}/lobby`;
  const refresh=useCallback(async()=>{
    try{
      const response=await fetch(url,{headers:{Authorization:`Bearer ${hostKey}`},cache:"no-store",signal:AbortSignal.timeout(9000)});
      if(response.ok)setLobby(await response.json());
    }catch{}
  },[url,hostKey]);
  useEffect(()=>{
    void refresh();
    const t=setInterval(()=>{if(document.visibilityState==="visible")void refresh();},6500);
    return ()=>clearInterval(t);
  },[refresh]);
  async function act(body:object){
    setBusy(true);setMessage("");
    try{
      const response=await fetch(url,{method:"POST",headers:{Authorization:`Bearer ${hostKey}`,"Content-Type":"application/json"},
        signal:AbortSignal.timeout(10000),body:JSON.stringify(body)});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"Couldn’t update player requests.");
      await refresh();onChange();
    }catch(e){setMessage(e instanceof Error?e.message:"Couldn’t update player requests.");}
    finally{setBusy(false);}
  }
  if(!lobby)return <p>Loading player requests… <button type="button" onClick={()=>void refresh()}>Retry</button></p>;
  const link=`${location.origin}/join/${encodeURIComponent(packId)}`;
  return <section style={{margin:"16px 0",padding:14,border:"1px solid #d1d5db",borderRadius:12}}>
    <h2 style={{margin:"0 0 6px"}}>Player requests</h2>
    {lobby.open?<>
      <p>Share one join link. Each player requests cards by nickname, then gets only the cards you approve in this lobby.</p>
      <p style={{display:"flex",gap:10,flexWrap:"wrap"}}>
        <a href={link} target="_blank" rel="noopener noreferrer">Open player link</a>
        <button type="button" onClick={async()=>{
          try{await navigator.clipboard.writeText(link);setMessage("Player link copied.");}
          catch{setMessage("Open the player link and copy its address.");}
        }}>Copy player link</button>
        <button type="button" onClick={()=>void refresh()}>Refresh requests</button>
      </p>
      {lobby.started&&<p>Assignments are locked until the next round.</p>}
      {lobby.players.length?<ul>{lobby.players.map(p=><li key={p.id} style={{marginBottom:8}}>
        <strong>{p.name}</strong>{" "}
        {p.cards.length?`• ${p.cards.length} card${p.cards.length===1?"":"s"} approved`:
          <><button type="button" disabled={busy||lobby.started} onClick={()=>void act({action:"approve",id:p.id,count:1})}>Approve 1 card</button>{" "}
          <button type="button" disabled={busy||lobby.started} onClick={()=>void act({action:"approve",id:p.id,count:2})}>Approve 2 cards</button></>}
      </li>)}</ul>:<p>No requests yet.</p>}
    </>:<>
      <p>Optional: open a shared join link and approve one or two cards per player. In this mode, only approved or named cards can win.</p>
      <button type="button" disabled={busy||lobby.started} onClick={()=>void act({action:"open"})}>Enable player requests</button>
    </>}
    {message&&<p role="status">{message}</p>}
  </section>;
}
