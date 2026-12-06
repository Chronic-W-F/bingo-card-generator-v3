"use client";
import {use,useEffect,useState,type CSSProperties} from "react";
import {TieNoticeGate} from "@/app/components/TieNoticeGate";
import {BUNDLE_PDF_PAGES,validBundleToken} from "@/lib/cardBundles";
type Bundle={name:string;title:string;cards:string[];tieNotice?:string};
const link:CSSProperties={padding:12,display:"inline-block",border:"1px solid #cbd5e1",borderRadius:10,color:"#142b20",background:"#eef8ef",fontWeight:650};
export default function Page({params}:{params:Promise<{packId:string;token:string}>}){
  const {packId,token}=use(params);
  const [data,setData]=useState<Bundle|null>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    if(!validBundleToken(token)){setError("This card bundle link was not found.");return;}
    const controller=new AbortController();
    fetch(`/api/packs/${encodeURIComponent(packId)}/bundles?token=${encodeURIComponent(token)}`,{signal:controller.signal,cache:"no-store"})
      .then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);setData(body);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message || "Couldn’t open your cards.");});
    return ()=>controller.abort();
  },[packId,token]);
  const content=<main style={{maxWidth:730,margin:"0 auto",padding:16,fontFamily:"system-ui"}}>
    <h1>{data?.title || "Your Bingo Cards"}</h1>
    {error?<p role="alert">{error}</p>:!data?<p role="status">Opening your cards…</p>:<>
      <p><strong>{data.name}</strong> · {data.cards.length} live cards</p>
      <p>Tap a card to play. Your live cards update when Caller makes a call. Keep this bundle link private.</p>
      <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
        {Array.from({length:Math.ceil(data.cards.length/BUNDLE_PDF_PAGES)},(_,i)=>{
          const end=Math.min(data.cards.length,(i+1)*BUNDLE_PDF_PAGES);
          return <a key={i} style={link} href={`/api/packs/${encodeURIComponent(packId)}/pdf?token=${encodeURIComponent(token)}&part=${i+1}`}>
            {data.cards.length<=BUNDLE_PDF_PAGES?"Download cards (PDF)":`Download cards ${i*BUNDLE_PDF_PAGES+1}–${end} (PDF)`}
          </a>;
        })}
      </div>
      <h2>Live cards</h2>
      <nav aria-label="Your live cards" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(110px,1fr))",gap:8}}>
        {data.cards.map((id,index)=><a style={link} key={id} href={`/card/${encodeURIComponent(packId)}/${encodeURIComponent(id)}`}>Open card {index+1}</a>)}
      </nav>
    </>}
  </main>;
  return data&&!error?<TieNoticeGate key={`${packId}/${token}`} notice={data.tieNotice}>{content}</TieNoticeGate>:content;
}
