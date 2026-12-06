"use client";
import {useEffect,useState,type ReactNode} from "react";
import {tieNoticeText} from "@/lib/tieNotice";

export function TieNoticeGate({notice,children}:{notice?:string;children:ReactNode}){
  const [checked,setChecked]=useState(false);
  const [continued,setContinued]=useState(false);
  useEffect(()=>{
    function onPageShow(event:PageTransitionEvent){
      if(event.persisted){setChecked(false);setContinued(false);}
    }
    window.addEventListener("pageshow",onPageShow);
    return ()=>window.removeEventListener("pageshow",onPageShow);
  },[]);
  if(continued)return <>{children}</>;
  return <main style={{maxWidth:580,margin:"0 auto",padding:"clamp(16px,5vw,32px)",fontFamily:"system-ui"}}>
    <section style={{background:"#f5f8f4",border:"1px solid #a2b89c",borderRadius:16,padding:20,marginTop:22}}>
      <h1 style={{marginTop:0}}>Before you open your cards</h1>
      <h2 style={{fontSize:"1.15rem"}}>Tie rules</h2>
      <p style={{lineHeight:1.5,overflowWrap:"anywhere"}}>{tieNoticeText(notice)}</p>
      <form onSubmit={event=>{event.preventDefault();if(checked)setContinued(true);}}>
        <label style={{display:"flex",alignItems:"center",gap:10,minHeight:44,fontWeight:650}}>
          <input type="checkbox" checked={checked} required onChange={e=>setChecked(e.target.checked)} style={{width:20,height:20,flexShrink:0}} />
          I’ve read and understand the tie rules.
        </label>
        <button type="submit" disabled={!checked} style={{marginTop:12,minHeight:44,padding:"8px 16px",border:"1px solid #162819",borderRadius:8,background:checked?"#162819":"#dce4da",color:checked?"white":"#344338",fontSize:16,fontWeight:700}}>Continue to cards</button>
      </form>
    </section>
  </main>;
}
