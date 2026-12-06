"use client";
import {useCallback,useEffect,useRef,useState,type FormEvent,type CSSProperties} from "react";
import {parseCardQuantity} from "@/lib/packSafety";

type Entry={token:string;name:string;count:number};
type Inventory={total:number;issued:number;remaining:number;locked:boolean;lobby:boolean;bundles:Entry[]};
const row:CSSProperties={display:"flex",alignItems:"end",gap:10,flexWrap:"wrap"};
const control:CSSProperties={minHeight:44,padding:"8px 12px",fontSize:16};
export function CardBundles({packId,hostKey,onChange}:{packId:string;hostKey:string;onChange:()=>void}){
  const [inventory,setInventory]=useState<Inventory|null>(null);
  const [name,setName]=useState("");
  const [quantity,setQuantity]=useState("");
  const [message,setMessage]=useState("");
  const [busy,setBusy]=useState(false);
  const [copyBox,setCopyBox]=useState("");
  const attempt=useRef<{id:string;signature:string}|null>(null);
  const pending=useRef(false);
  const url=`/api/packs/${encodeURIComponent(packId)}/bundles`;
  const refresh=useCallback(async()=>{
    try{
      const response=await fetch(url,{headers:{Authorization:`Bearer ${hostKey}`},cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(response.ok)setInventory(await response.json());
    }catch{}
  },[url,hostKey]);
  useEffect(()=>{
    void refresh();
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void refresh();},7000);
    return ()=>clearInterval(timer);
  },[refresh]);
  async function copy(token:string){
    const link=`${location.origin}/bundle/${encodeURIComponent(packId)}/${encodeURIComponent(token)}`;
    setCopyBox(link);
    try{await navigator.clipboard.writeText(link);setMessage("Bundle link copied. Send it privately to the recipient.");}
    catch{setMessage("Bundle link ready below. Select it and copy it to send.");}
  }
  async function issue(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(pending.current || !inventory || inventory.locked || inventory.lobby)return;
    const count=parseCardQuantity(quantity), cleanName=name.trim();
    if(!cleanName || count===null || count>inventory.remaining){setMessage(`Enter a nickname and 1 to ${inventory.remaining} cards.`);return;}
    const signature=JSON.stringify([cleanName,count]);
    const saved=attempt.current?.signature===signature?attempt.current:{id:crypto.randomUUID(),signature};
    attempt.current=saved;
    pending.current=true;setBusy(true);setMessage("");setCopyBox("");
    try{
      const response=await fetch(url,{method:"POST",headers:{Authorization:`Bearer ${hostKey}`,"Content-Type":"application/json"},
        body:JSON.stringify({name:cleanName,count,requestId:saved.id}),signal:AbortSignal.timeout(12000)});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"Couldn’t issue those cards.");
      attempt.current=null;setName("");setQuantity("");
      await copy(result.token);
      await refresh();onChange();
    }catch(e){setMessage(e instanceof Error && e.name!=="TimeoutError"?e.message:"Couldn’t confirm the bundle. Retry the same form before sending.");}
    finally{pending.current=false;setBusy(false);}
  }
  return <section style={{margin:"16px 0",padding:14,border:"1px solid #cbd5e1",borderRadius:12}} aria-label="Private card bundles">
    <h2 style={{margin:"0 0 8px"}}>Private card bundles</h2>
    {!inventory?<button style={control} type="button" onClick={()=>void refresh()}>Load bundle controls</button>:<>
      <p><strong>{inventory.issued} of {inventory.total} issued in bundles</strong> · {inventory.remaining} available</p>
      {inventory.lobby ? <p>This pack uses the shared lobby. Use a new pack for private bundles.</p> :
      inventory.locked ? <p>Card list locked. Existing links still work.</p> :
      inventory.remaining>0 ? <>
        <p>Reserve cards and send one private link. Once you issue a bundle, only cards issued in bundles can win. The list locks on the first call.</p>
        <form onSubmit={issue} style={row}>
          <label style={{display:"grid",gap:4}}>Player nickname
            <input style={control} value={name} onChange={e=>setName(e.target.value)} maxLength={64} required disabled={busy}/>
          </label>
          <label style={{display:"grid",gap:4}}>Number of cards
            <input style={{...control,width:125}} value={quantity} onChange={e=>setQuantity(e.target.value)} inputMode="numeric" required disabled={busy}/>
          </label>
          <button style={control} type="submit" disabled={busy}>{busy?"Reserving…":"Create bundle link"}</button>
        </form>
      </> : <p>No cards left to issue.</p>}
      {message && <p role="status">{message}</p>}
      {copyBox && <input aria-label="Private bundle link" readOnly value={copyBox} onFocus={e=>e.currentTarget.select()} style={{...control,width:"100%"}} />}
      {inventory.bundles.length>0 && <details style={{marginTop:12}}>
        <summary>Issued links ({inventory.bundles.length})</summary>
        <ul>{inventory.bundles.map(entry=><li key={entry.token} style={{marginTop:8}}>
          <strong>{entry.name}</strong> · {entry.count} cards{" "}
          <button type="button" style={control} onClick={()=>void copy(entry.token)}>Copy link</button>
        </li>)}</ul>
      </details>}
    </>}
  </section>;
}
