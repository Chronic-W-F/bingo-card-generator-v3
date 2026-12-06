import {readHostKey,hasHostKey} from "@/lib/liveHostAuth";
import {getDb} from "@/lib/firebaseAdmin";
import {validPackId} from "@/lib/hostSession";
import {eligibleCards,firstPattern,isPattern,recordRoundWin,validCalls,type StoredCard} from "@/lib/liveCalls";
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
    const key=readHostKey(req);
    const isHost=!!(key && round && hasHostKey(key,round.hostHash));
    const headers=key || new URL(req.url).searchParams.get("fresh")==="1"?mutable:cachePublic;
    // Existing packs never had a host key; their cards still work manually.
    return Response.json(round?{enabled:true,called:round.called,revision:round.revision,winnerIds:round.winnerIds || [],pattern:round.pattern || "blackout",winnerNames:round.winnerNames || {},endedAt:round.endedAt || null,retiredIds:round.retiredIds || [],tieNotice:round.tieNotice || undefined,bundleMode:!!round.bundleMode,bundleLocked:!!round.bundleLocked,bundledCount:round.bundleCardIds?.length || 0,...(isHost?{roundWins:round.roundWins || [],...(round.bundleMode?{bundleCardIds:round.bundleCardIds || []}:{})}:{})}:
      {enabled:false,called:[],revision:0,winnerIds:[],pattern:"blackout",winnerNames:{}},{headers});
  } catch {
    return Response.json({error:"Live calls are temporarily unavailable."},{status:503,headers:mutable});
  }
}

export async function PUT(req:Request,{params}:Context) {
  const {packId}=await params;
  const key=readHostKey(req);
  if (!validPackId(packId) || !key) return Response.json({error:"Only the host can update live calls."},{status:403,headers:mutable});
  let body:{called:unknown;revision:unknown;pattern?:unknown;endGame?:unknown;nextRound?:unknown};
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
    const result=await getDb().runTransaction(async tx=>{
      const round=(await tx.get(ref)).data();
      if(!round || !hasHostKey(key,round.hostHash)) return {status:403,error:"Only the host can update live calls."};
      if(round.endedAt) return {status:409,error:"This game has ended. Its final results are read-only."};
      if(body.revision!==round.revision) return {status:409,error:"Calls changed in another tab. Reload your game before drawing."};
      if(body.endGame === true){
        const endedAt=Date.now();
        const revision=round.revision+1;
        const roundWins=recordRoundWin(round.roundWins || [],round.winnerIds || [],round.winnerNames || {});
        tx.update(ref,{endedAt,revision,roundWins});
        return {status:200,endedAt,revision};
      }
      if(body.nextRound===true){
        if(!Array.isArray(round.winnerIds) || !round.winnerIds.length || !Array.isArray(body.called) || body.called.length)
          return {status:422,error:"Finish this round before opening the next one."};
        const retiredIds=[...new Set<string>([...(round.retiredIds || []),...round.winnerIds])];
        const cards=(await tx.get(ref.parent.parent!)).data()?.cards || [];
        const names=round.lobbyEnabled ? ((await tx.get(ref.parent.doc("assignments"))).data()?.names || {}) : undefined;
        if(!eligibleCards(cards.filter((card:StoredCard)=>!round.bundleMode || round.bundleCardIds?.includes(card.id)),retiredIds,names).length)
          return {status:422,error:"No eligible cards are left. End Game to keep the result and make a fresh pack."};
        const revision=round.revision+1;
        const roundWins=recordRoundWin(round.roundWins || [],round.winnerIds,round.winnerNames || {});
        tx.update(ref,{retiredIds,called:[],winnerIds:[],winnerNames:{},revision,roundWins});
        return {status:200,retiredIds,called:[],winnerIds:[],winnerNames:{},revision,pattern:round.pattern};
      }
      if(!validCalls(body.called,round.allowed)) return {status:400,error:"Calls must match this game’s squares, with no duplicates."};
      const previous=isPattern(round.pattern)?round.pattern:"blackout";
      if(body.pattern!==undefined && !isPattern(body.pattern)) return {status:400,error:"Choose a valid winning pattern."};
      const pattern=isPattern(body.pattern)?body.pattern:previous;
      if(pattern!==previous && (round.called.length || body.called.length)) return {status:409,error:"Reset the round before changing its winning pattern."};
      const revision=round.revision+1;
      const packRef=ref.parent.parent!;
      const pack = body.called.length ? (await tx.get(packRef)).data() : null;
      const retiredIds:string[]=round.retiredIds || [];
      const names = body.called.length ? (await tx.get(ref.parent.doc("assignments"))).data()?.names || {} : {};
      const issued=new Set<string>(round.bundleCardIds || []);
      const cards=eligibleCards<StoredCard>((pack?.cards || []).filter((card:StoredCard)=>!round.bundleMode || issued.has(card.id)),retiredIds,round.lobbyEnabled ? names : undefined);
      if(body.called.length && !cards.length) return {status:422,error:"No eligible cards. Approve or name a card that has not won, or end this game."};
      const {winnerIds,callCount} = firstPattern(cards,body.called,CENTER_LABEL,pattern);
      const called=body.called.slice(0,callCount);
      const winnerNames=Object.fromEntries(winnerIds.filter(id=>typeof names[id]==="string").map(id=>[id,names[id]]));
      const bundleLocked=!!(round.bundleLocked || (round.bundleMode && called.length));
      tx.update(ref,{called,revision,winnerIds,winnerNames,pattern,...(round.bundleMode?{bundleLocked}:{})});
      return {status:200,revision,called,winnerIds,winnerNames,pattern,retiredIds,bundleLocked,bundledCount:issued.size};
    });
    const {status,...data}=result;
    return Response.json(data,{status,headers:mutable});
  } catch {
    return Response.json({error:"Couldn’t confirm the live update. Reload the game to check the last call."},{status:503,headers:mutable});
  }
}
