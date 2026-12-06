import React from "react";
import {renderToBuffer} from "@react-pdf/renderer";
import {hasHostKey,readHostKey} from "@/lib/liveHostAuth";
import {getDb} from "@/lib/firebaseAdmin";
import {validPackId} from "@/lib/hostSession";
import {printableArtwork} from "@/lib/printArtwork";
import BingoPackPdf from "@/pdf/BingoPackPdf";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(_req: Request,{params}:{params:Promise<{packId:string}>}) {
 const {packId}=await params;
 if (!validPackId(packId)) return Response.json({error:"Game not found."},{status:404});
 try {
   const pack=getDb().collection("bingoPacks").doc(packId);
   const round=(await pack.collection("live").doc("round").get()).data();
   const key=readHostKey(_req);
   if(round?.lobbyEnabled && (!key || !hasHostKey(key,round.hostHash))) return Response.json({error:"Use the private host link for the full PDF pack."},{status:403,headers:{"Cache-Control":"private, no-store"}});
   const saved=(await pack.get()).data();
   if (!saved || !Array.isArray(saved.cards)) return Response.json({error:"Game not found."},{status:404});
   const cards=saved.cards.map(({id,size,gridFlat}:{id:string;size:number;gridFlat:string[]})=>({
     id,grid:Array.from({length:size},(_,i)=>gridFlat.slice(i*size,(i+1)*size)),
   }));
   const pdf=await renderToBuffer(React.createElement(BingoPackPdf as any,{
     cards,title:saved.title,sponsorName:saved.sponsorName,
     bannerImageUrl:await printableArtwork(saved.bannerImageUrl || "/banners/current.png"),
   }));
   return new Response(new Uint8Array(pdf),{headers:{
     "Content-Type":"application/pdf","Content-Disposition":`attachment; filename="bingo-${packId}.pdf"`,
     "Cache-Control":"no-store",
   }});
 } catch(e) {
   console.error("Pack PDF failed",e instanceof Error ? e.name : "unknown");
   return Response.json({error:"Couldn’t create the pack PDF. The game is still saved."},{status:500});
 }
}
