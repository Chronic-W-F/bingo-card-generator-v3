import React from "react";
import {renderToBuffer} from "@react-pdf/renderer";
import {hasHostKey,readHostKey} from "@/lib/liveHostAuth";
import {getDb} from "@/lib/firebaseAdmin";
import {validPackId} from "@/lib/hostSession";
import {printableArtwork} from "@/lib/printArtwork";
import {BUNDLE_PDF_PAGES,validBundleToken,type CardBundle} from "@/lib/cardBundles";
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
   const query=new URL(_req.url).searchParams, token=query.get("token");
   let selected:string[]|null=null, part=1;
   if(token!==null){
     if(!validBundleToken(token))return Response.json({error:"Invalid card bundle."},{status:404,headers:{"Cache-Control":"no-store"}});
     const records:CardBundle[]=(await pack.collection("live").doc("bundles").get()).data()?.records || [];
     const bundle=records.find(record=>record.token===token);
     part=Number(query.get("part") || "1");
     if(!bundle||!Number.isInteger(part)||part<1||part>Math.ceil(bundle.cards.length/BUNDLE_PDF_PAGES))
       return Response.json({error:"Bundle or PDF part not found."},{status:404,headers:{"Cache-Control":"no-store"}});
     selected=bundle.cards.slice((part-1)*BUNDLE_PDF_PAGES,part*BUNDLE_PDF_PAGES);
   }else if((round?.lobbyEnabled || round?.bundleMode) && (!key || !hasHostKey(key,round.hostHash))) return Response.json({error:"Use the private host link for the full PDF pack."},{status:403,headers:{"Cache-Control":"private, no-store"}});
   const saved=(await pack.get()).data();
   if (!saved || !Array.isArray(saved.cards)) return Response.json({error:"Game not found."},{status:404});
   const permitted=selected?new Set(selected):null;
   const cards=saved.cards.filter((card:{id:string})=>!permitted||permitted.has(card.id)).map(({id,size,gridFlat}:{id:string;size:number;gridFlat:string[]})=>({
     id,grid:Array.from({length:size},(_,i)=>gridFlat.slice(i*size,(i+1)*size)),
   }));
   const pdf=await renderToBuffer(React.createElement(BingoPackPdf as any,{
     cards,title:saved.title,sponsorName:saved.sponsorName,tieNotice:saved.tieNotice,
     bannerImageUrl:await printableArtwork(saved.bannerImageUrl || "/banners/current.png"),
   }));
   return new Response(new Uint8Array(pdf),{headers:{
     "Content-Type":"application/pdf","Content-Disposition":`attachment; filename="bingo-${packId}${token!==null?`-cards-${part}`:""}.pdf"`,
     "Cache-Control":"no-store","Referrer-Policy":"no-referrer",
   }});
 } catch(e) {
   console.error("Pack PDF failed",e instanceof Error ? e.name : "unknown");
   return Response.json({error:"Couldn’t create the pack PDF. The game is still saved."},{status:500});
 }
}
