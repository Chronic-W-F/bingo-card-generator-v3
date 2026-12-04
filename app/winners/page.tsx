"use client";
import {useEffect} from "react";
import {validPackId} from "@/lib/hostSession";

export default function WinnersEntry(){
  useEffect(()=>{
    try {
      const id=localStorage.getItem("syndicate-nights:lastPackId:v1");
      if(validPackId(id)) location.replace(`/winners/${encodeURIComponent(id)}`);
    } catch {}
  },[]);
  return <main style={{maxWidth:700,margin:"2rem auto",padding:16,fontFamily:"system-ui"}}>
    <h1>Winners</h1>
    <p>Open a game in Caller or generate a new pack before checking winners.</p>
    <a href="/caller">Open Caller</a>{" · "}<a href="/?nosplash=1">Open Generator</a>
  </main>;
}
