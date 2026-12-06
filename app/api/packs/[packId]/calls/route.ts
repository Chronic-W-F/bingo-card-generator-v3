import {createHash,timingSafeEqual} from "node:crypto";
import {getDb} from "@/lib/firebaseAdmin";
import {validPackId} from "@/lib/hostSession";
import {firstBlackoutCards,validCalls} from "@/lib/liveCalls";
import {CENTER_LABEL} from "@/lib/bingo";

export const runtime = "nodejs";
type Context = {params:Promise<{packId:string}>};
const mutable = {"Cache-Control":"no-store"};
const cachePublic = {"Cache-Control":"public, max-age=0, s-maxage=2"};

function roundRef(packId: string) {
  return getDb().collection("bingoPacks").doc(packId).collection("live").doc("round");
}

export async function GET(req:Request,{params}:Context) {
  const {packId}=await params;
  if (!validPackId(packId)) return Response.json({error:"Game not found."},{status:404,headers:mutable});
  try {
    const round=(await roundRef(packId).get()).data();
    const headers=new URL(req.url).searchParams.get("fresh")==="1"?mutable:cachePublic;
    // Existing packs never had a host key; their cards still work manually.
    return Response.json(round?{enabled:true,called:round.called,revision:round.revision,winnerIds:round.winnerIds || []}:
      {enabled:false,called:[],revision:0,winnerIds:[]},{headers});
  } catch {
    return Response.json({error:"Live calls are temporarily unavailable."},{status:503,headers:mutable});
  }
}

export async function PUT(req:Request,{params}:Context) {
  const {packId}=await params;
  const key=req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
  if (!validPackId(packId) || !key) return Response.json({error:"Only the host can update live calls."},{status:403,headers:mutable});
  let body:{called:unknown;revision:unknown};
  try {
    const raw=await req.text();
    if(raw.length>40000) return Response.json({error:"Call list too large."},{status:413,headers:mutable});
    body=JSON.parse(raw);
    if(!body || !Number.isSafeInteger(body.revision)) throw Error();
  } catch {
    return Response.json({error:"Invalid call update."},{status:400,headers:mutable});
  }

  try {
    const ref=roundRef(packId);
    const digest=createHash("sha256").update(key).digest();
    const result=await getDb().runTransaction(async tx=>{
      const round=(await tx.get(ref)).data();
      if(!round || typeof round.hostHash!=="string" || !/^[0-9a-f]{64}$/.test(round.hostHash) ||
        !timingSafeEqual(digest,Buffer.from(round.hostHash,"hex"))) return {status:403,error:"Only the host can update live calls."};
      if(body.revision!==round.revision) return {status:409,error:"Calls changed in another tab. Reload your game before drawing."};
      if(!validCalls(body.called,round.allowed)) return {status:400,error:"Calls must match this game’s squares, with no duplicates."};
      const revision=round.revision+1;
      const pack = body.called.length ? (await tx.get(ref.parent.parent!)).data() : null;
      const winnerIds = firstBlackoutCards(pack?.cards || [], body.called, CENTER_LABEL);
      tx.update(ref,{called:body.called,revision,winnerIds});
      return {status:200,revision,winnerIds};
    });
    const {status,...data}=result;
    return Response.json(data,{status,headers:mutable});
  } catch {
    return Response.json({error:"Couldn’t confirm the live update. Reload the game to check the last call."},{status:503,headers:mutable});
  }
}
