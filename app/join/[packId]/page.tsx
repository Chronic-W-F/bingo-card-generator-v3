"use client";

import {use,useEffect,useState} from "react";

type Player={name:string;cards:string[]};
type Lobby={open:boolean;started:boolean;player:Player|null};

function getPlayerKey(packId:string):string{
  const name=`grower-bingo:player-key:${packId}`;
  const saved=localStorage.getItem(name);
  if(saved&&/^[A-Za-z0-9_-]{43}$/.test(saved)) return saved;
  const raw=crypto.getRandomValues(new Uint8Array(32));
  const key=btoa(String.fromCharCode(...raw)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  localStorage.setItem(name,key);
  return key;
}

export default function JoinPage({params}:{params:Promise<{packId:string}>}){
  const {packId}=use(params);
  const [key,setKey]=useState("");
  const [state,setState]=useState<Lobby|null>(null);
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const url=`/api/packs/${encodeURIComponent(packId)}/lobby`;
  useEffect(()=>{
    try{setKey(getPlayerKey(packId));}catch{setError("Open this link in a browser that lets you save your card on this device.");}
  },[packId]);
  useEffect(()=>{
    if(!key) return;
    let ended=false,inFlight=false;
    async function load(){
      if(ended||inFlight||document.visibilityState!=="visible") return;
      inFlight=true;
      try{
        const response=await fetch(url,{cache:"no-store",headers:{Authorization:`Bearer ${key}`},signal:AbortSignal.timeout(9000)});
        const next=await response.json();
        if(!response.ok) throw Error(next.error||"Couldn’t open this game.");
        if(!ended){setState(old=>({...next,player:next.player||old?.player||null}));setError("");}
      }catch(e){if(!ended)setError(e instanceof Error?e.message:"Couldn’t load the lobby. Reconnecting…");}
      finally{inFlight=false;}
    }
    void load();
    const interval=setInterval(load,5000);
    document.addEventListener("visibilitychange",load);
    return ()=>{ended=true;clearInterval(interval);document.removeEventListener("visibilitychange",load);};
  },[url,key]);

  async function join(){
    setBusy(true);setError("");
    try{
      const response=await fetch(url,{method:"POST",headers:{Authorization:`Bearer ${key}`,"Content-Type":"application/json"},
        body:JSON.stringify({action:"join",name}),signal:AbortSignal.timeout(10000)});
      const data=await response.json();
      if(!response.ok) throw Error(data.error||"Couldn’t request cards.");
      setState(old=>({open:true,started:old?.started||false,player:data.player}));
    }catch(e){setError(e instanceof Error?e.message:"Couldn’t request cards.");}
    finally{setBusy(false);}
  }

  return <main style={{maxWidth:520,margin:"3rem auto",padding:20,fontFamily:"system-ui"}}>
    <h1>Join Harvest Heroes Bingo</h1>
    {error&&<p role="alert">{error}</p>}
    {!state&&!error&&<p role="status">Opening game…</p>}
    {state?.player?.cards.length ? <>
      <p>Your cards are ready, <strong>{state.player.name}</strong>. Keep your card open and stay online for live calls.</p>
      <ul>{state.player.cards.map((id,i)=><li key={id}><a href={`/card/${encodeURIComponent(packId)}/${encodeURIComponent(id)}`}>Open card {i+1}</a></li>)}</ul>
    </>:state?.player?<p role="status">Request received for <strong>{state.player.name}</strong>. Your card link will show here after the host approves it.</p>:
    state?.open&&!state.started?<form onSubmit={e=>{e.preventDefault();void join();}}>
      <label style={{display:"grid",gap:6}}>Game nickname
        <input value={name} onChange={e=>setName(e.target.value)} required maxLength={64} style={{padding:10,fontSize:"1rem"}}/>
      </label>
      <p>Use a screen name, not private information. This name is shown to players if you win.</p>
      <button type="submit" disabled={busy||!key||!name.trim()} style={{padding:10}}>Request cards</button>
    </form>:state?.started?<p>This round has started. You can request cards when the host opens the next round.</p>:
    state?<p>The host hasn’t opened player requests yet.</p>:null}
    <p>Use this same browser to get back to your assigned cards.</p>
  </main>;
}
