// app/caller/page.tsx
"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";

import {tieNoticeText} from "@/lib/tieNotice";
import {hostKeyName,sameCalls,PATTERNS,isPattern,type Pattern,type CallSnapshot} from "@/lib/liveCalls";
import {readProgress,validPackId,type CallerState} from "@/lib/hostSession";

const POOL_KEY = "grower-bingo:pool:v1";
const CALLER_STATE_KEY = "grower-bingo:callerState:v1";
const LAST_PACK_KEY = "grower-bingo:lastPackId:v1";
const LAST_GENERATED_PACK_KEY = "grower-bingo:lastGeneratedPack:v1";

function packCallerKey(packId: string) {
  return `grower-bingo:callerState:${packId}`;
}

function normalizeLines(text: string): string[] {
  return text
    .split(/\r?\n/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

function uniqCaseSensitive(items: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const it of items) {
    if (seen.has(it)) continue;
    seen.add(it);
    out.push(it);
  }
  return out;
}

function shuffle<T>(arr: T[]) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = a[i];
    a[i] = a[j];
    a[j] = tmp;
  }
  return a;
}

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function saveCallerStateEverywhere(state: CallerState) {
  try {
    window.localStorage.setItem(CALLER_STATE_KEY, JSON.stringify(state));
    window.localStorage.setItem(packCallerKey(state.packId), JSON.stringify(state));
    window.localStorage.setItem(LAST_PACK_KEY, state.packId);
    return true;
  } catch {
    return false;
  }
}

function formatSavedAt(ts: number | null) {
  if (!ts) return "Never";
  try {
    return new Date(ts).toLocaleString();
  } catch {
    return "Saved";
  }
}

function resolveBestPackId(): string {
  const explicit = new URLSearchParams(window.location.search).get("pack");
  if (explicit !== null) return validPackId(explicit) ? explicit : "";
  const lp = window.localStorage.getItem(LAST_PACK_KEY) || "";

  // Prefer the last generated pack (fixes "stuck packId" after regenerating)
  const restored = safeJsonParse<any>(window.localStorage.getItem(LAST_GENERATED_PACK_KEY));
  const restoredPackId = restored?.cardsPack?.packId || restored?.requestKey || "";

  return validPackId(lp) ? lp : validPackId(restoredPackId) ? restoredPackId : "";
}

const action: React.CSSProperties = {
  minHeight:44,padding:"10px 14px",borderRadius:10,border:"1px solid #cbd5e1",background:"white",
  color:"#111827",fontWeight:650,overflowWrap:"anywhere",
};
const primaryAction: React.CSSProperties = {...action,background:"#111827",borderColor:"#111827",color:"white"};
const endAction: React.CSSProperties = {...action,background:"#fef2f2",borderColor:"#b91c1c",color:"#991b1b"};
const row: React.CSSProperties = {display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"};

export default function CallerPage() {
  const [endedAt,setEndedAt]=useState<number|null>(null);
  const [live,setLive]=useState<boolean|null>(null);
  const [hostKey,setHostKey]=useState("");
  const [tieNotice,setTieNotice]=useState("");
  const [bundledCount,setBundledCount]=useState(0);
  const [bundleLocked,setBundleLocked]=useState(false);
  const [retiredIds,setRetiredIds]=useState<string[]>([]);
  const [winnerIds,setWinnerIds]=useState<string[]>([]);
  const [winnerNames,setWinnerNames]=useState<Record<string,string>>({});
  const [pattern,setPattern]=useState<Pattern>("blackout");
  const [syncing,setSyncing]=useState(false);
  const [needsReload,setNeedsReload]=useState(false);
  const revision=useRef(0),mutationInFlight=useRef(false);
  const cannotDraw=!!endedAt || syncing || needsReload || live===null || (live && !hostKey);
  const [packId, setPackId] = useState<string>("");
  const [opening, setOpening] = useState(true);
  const [retry, setRetry] = useState(0);
  const [packInput,setPackInput] = useState("");
  const [gameTitle,setGameTitle] = useState("");


  // Let mobile type freely; clamp only when drawing / blur.
  const [drawCountInput, setDrawCountInput] = useState<string>("10");

  const [poolText, setPoolText] = useState<string>("");
  const [poolItems, setPoolItems] = useState<string[]>([]);

  const [remaining, setRemaining] = useState<string[]>([]);
  const [called, setCalled] = useState<string[]>([]);
  const [lastBatch, setLastBatch] = useState<string[]>([]);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  const [statusMsg, setStatusMsg] = useState<string>("");
  const [error, setError] = useState<string>("");

  // confirm modal
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmCount, setConfirmCount] = useState<number>(0);
  const [confirmPreview, setConfirmPreview] = useState<string[]>([]);

  const uniqueCount = poolItems.length;

  const drawCount = useMemo(() => {
    const raw = Number.parseInt(drawCountInput, 10);
    if (!Number.isFinite(raw)) return live ? 1 : 10;
    return Math.max(1, Math.min(50, raw));
  }, [drawCountInput,live]);

  function applyProgress(state: CallerState) {
    setPoolText(state.pool.join("\n"));
    setPoolItems(state.pool);
    setRemaining(state.remaining);
    setCalled(state.called);
    setLastBatch(state.lastBatch);
    setLastSavedAt(state.savedAt);
  }

  useEffect(() => {
    let cancelled=false;
    setOpening(true);setError("");setLive(null);setNeedsReload(false);
    async function openGame() {
      const id=resolveBestPackId();
      setPackId(id);
      if(!id) return;
      let cached:{title?:string;usedItems?:string[]}|null=null, state:CallerState|null=null, key="";
      try {
        cached=safeJsonParse(localStorage.getItem(`grower-bingo:pack:${id}`));
        state=readProgress(localStorage.getItem(packCallerKey(id))||"",id) ||
          readProgress(localStorage.getItem(CALLER_STATE_KEY)||"",id);
        key=localStorage.getItem(hostKeyName(id))||"";
      } catch {}
      const transfer = new URLSearchParams(location.hash.slice(1)).get("host");
      if (transfer && /^[A-Za-z0-9_-]{43}$/.test(transfer)) {
        key=transfer;
        try {
          localStorage.setItem(hostKeyName(id),key);
          history.replaceState(history.state,"",location.pathname+location.search);
        } catch {}
      }
      const req=await fetch(`/api/packs/${encodeURIComponent(id)}/calls?fresh=1`,{
        cache:"no-store",signal:AbortSignal.timeout(10000),
      });
      if(!req.ok) throw new Error("Couldn’t check live calls. Retry the game.");
      const liveData:CallSnapshot=await req.json();
      let data=cached;
      if (!data?.usedItems?.length && !state) {
        const res=await fetch(`/api/packs/${encodeURIComponent(id)}?view=caller`,{
          cache:"no-store",signal:AbortSignal.timeout(12000),
        });
        if (!res.ok) throw new Error(res.status===404?"Game not found. Check the game ID.":"Couldn’t open the game. Please retry.");
        data=(await res.json()).pack;
      }
      if(cancelled) return;
      revision.current=liveData.revision;
      setLive(liveData.enabled);setHostKey(key);
      setEndedAt(liveData.endedAt || null);
      setBundledCount(liveData.bundledCount || 0);setBundleLocked(!!liveData.bundleLocked);
      setWinnerIds(liveData.winnerIds || []);
      setTieNotice(liveData.tieNotice || "");
      setRetiredIds(liveData.retiredIds || []);
      setWinnerNames(liveData.winnerNames || {});
      setPattern(isPattern(liveData.pattern)?liveData.pattern:"blackout");
      setDrawCountInput(liveData.enabled ? "1" : "10");
      const pool=state?.pool || uniqCaseSensitive((data?.usedItems || []).filter(item=>typeof item==="string" && item.trim()));
      if(pool.length<24) throw new Error("This game doesn’t have enough squares to call.");
      const authoritative=liveData.enabled?liveData.called:state?.called||[];
      const savedMatches=state && sameCalls(state.called,authoritative);
      const calledSet=new Set(authoritative);
      applyProgress(savedMatches && state?state:{packId:id,savedAt:null,pool,remaining:shuffle(pool.filter(x=>!calledSet.has(x))),called:authoritative,lastBatch:[]});
      setGameTitle(data?.title||"");
      setStatusMsg(liveData.endedAt?"This game is closed. Final results are preserved.":liveData.enabled?(key?"Live calls are ready.":"This browser has the game link, but not its host controls. Open Caller in the browser that generated the cards."):"Older game: cards can be marked by hand, but live calls are not available.");
    }
    openGame().catch(e=>{
      if(!cancelled) setError(e.name==="TimeoutError"?"The game took too long to load. Please retry.":e.message);
    }).finally(()=>{if(!cancelled)setOpening(false);});
    return ()=>{cancelled=true;};
  },[retry]);

  // Keep edits separate from the active deck until the host saves and reshuffles.
  function persistPoolOnly(items: string[]) {
    try {
      window.localStorage.setItem(POOL_KEY, items.join("\n"));
    } catch {
      // ignore
    }
  }

  async function saveProgress(state:CallerState, success:string, selected?:Pattern, nextRound=false) {
    if(cannotDraw || mutationInFlight.current) return;
    if(live) {
      mutationInFlight.current=true;
      setSyncing(true);
      setStatusMsg("Sending calls to player cards…");
      try {
        const result=await fetch(`/api/packs/${encodeURIComponent(packId)}/calls`,{
          method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${hostKey}`},
          body:JSON.stringify({called:state.called,revision:revision.current,pattern:selected,nextRound}),signal:AbortSignal.timeout(10000),
        });
        const body=await result.json();
        if(!result.ok){
          const error=new Error(body.error||"Couldn’t confirm what players received.");
          if(result.status===422) error.name="CardEligibilityError";
          throw error;
        }
        revision.current=body.revision;
        setWinnerIds(body.winnerIds || []);
        setRetiredIds(body.retiredIds || []);
        if(body.bundleLocked)setBundleLocked(true);
        if(typeof body.bundledCount==="number")setBundledCount(body.bundledCount);
        setWinnerNames(body.winnerNames || {});
        if(isPattern(body.pattern)) setPattern(body.pattern);
        if(Array.isArray(body.called) && body.called.length < state.called.length){
          const pending=state.called.slice(body.called.length);
          const accepted=new Set(body.called);
          state={...state,called:body.called,remaining:[...pending,...state.remaining],lastBatch:state.lastBatch.filter(label=>accepted.has(label))};
          success="Stopped at the winning call.";
        }
      } catch(error) {
        setStatusMsg("");
        setNeedsReload(!(error instanceof Error && error.name==="CardEligibilityError"));
        setError(error instanceof Error && error.name!=="TimeoutError"?error.message:"Couldn’t confirm the update. Reload calls before continuing.");
        return;
      } finally {mutationInFlight.current=false;setSyncing(false);}
    }
    applyProgress(state);
    const saved=saveCallerStateEverywhere(state);
    setStatusMsg(live?success+" Player cards will update automatically.":
      saved?success:"This browser couldn’t save your progress. Download a backup before leaving.");
  }

  async function endGame() {
    if (!live || !hostKey || cannotDraw || mutationInFlight.current) return;
    const warning = winnerIds.length
      ? "End this game? Its winner and cards stay visible, but you can’t call or start another round with this pack."
      : "End this game without a winner? Its cards stay visible, but you can’t restart this pack.";
    if (!window.confirm(warning)) return;
    mutationInFlight.current=true;
    setSyncing(true);
    setError("");
    try {
      const response = await fetch(`/api/packs/${encodeURIComponent(packId)}/calls`, {
        method:"PUT",headers:{"Content-Type":"application/json",Authorization:`Bearer ${hostKey}`},
        body:JSON.stringify({endGame:true,revision:revision.current}),signal:AbortSignal.timeout(10000),
      });
      const result = await response.json();
      if (!response.ok || !result.endedAt) throw new Error(result.error || "Couldn’t confirm the game ended.");
      revision.current=result.revision;
      setEndedAt(result.endedAt);
      setStatusMsg("Game ended. Its original cards and final results are still available.");
    } catch (e) {
      setNeedsReload(true);
      setError(e instanceof Error && e.name !== "TimeoutError" ? e.message : "Couldn’t confirm the game ended. Reload calls.");
    } finally {mutationInFlight.current=false;setSyncing(false);}
  }

  function exportProgress() {
    const state:CallerState={packId,pool:poolItems,remaining,called,lastBatch,savedAt:Date.now()};
    const url=URL.createObjectURL(new Blob([JSON.stringify(state)],{type:"application/json"}));
    const link=document.createElement("a");
    link.href=url;
    link.download=`bingo-progress-${packId}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),10000);
  }

  async function importProgress(file:File) {
    if (file.size>2*1024*1024) {setError("Choose a bingo progress backup smaller than 2 MB.");return;}
    try {
      const state=readProgress(await file.text(),packId);
      if (!state) {setError("This isn’t a valid progress backup for the game you opened.");return;}
      if (called.length && !window.confirm("Replace the calls currently saved on this device?")) return;
      setError("");
      const next={...state,savedAt:Date.now()};
      await saveProgress(next,"Game progress restored.");
    } catch {setError("Couldn’t read that backup. Try the downloaded JSON file.");}
  }

  function handleSavePoolAndReshuffle() {
    setError("");
    if (called.length && !window.confirm("Clear all calls and reshuffle this game?")) return;
    const normalized = uniqCaseSensitive(normalizeLines(poolText));

    if (normalized.length !== poolItems.length || normalized.some(item => !poolItems.includes(item))) {
      setError("The caller pool is locked to the squares actually printed on this pack. Create a new pack to change them.");
      return;
    }

    const thisPackId = packId;
    const shuffled = shuffle(normalized);

    persistPoolOnly(normalized);

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: normalized,
      remaining: shuffled,
      called: [],
      lastBatch: [],
    };

    void saveProgress(nextState,"Caller pool saved and reshuffled.");
  }

  function openConfirmNextDraw() {
    setError("");

    if (poolItems.length < 24) {
      setError("Pool too small. Need at least 24 unique items.");
      return;
    }
    if (remaining.length === 0) {
      setError("No remaining items. Game is exhausted.");
      return;
    }

    const count = Math.min(drawCount, remaining.length);
    const preview = remaining.slice(0, Math.min(count, 12));
    setConfirmCount(count);
    setConfirmPreview(preview);
    setConfirmOpen(true);

    setStatusMsg(`Ready to draw ${count}.`);
  }

  function doNextDrawConfirmed() {
    setConfirmOpen(false);
    if(cannotDraw || winnerIds.length) return;
    setError("");

    const thisPackId = packId;

    const count = Math.min(drawCount, remaining.length);
    const batch = remaining.slice(0, count);
    const nextRemaining = remaining.slice(count);
    const nextCalled = [...called, ...batch];

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: poolItems,
      remaining: nextRemaining,
      called: nextCalled,
      lastBatch: batch,
    };

    void saveProgress(nextState,`Drew ${count}.`);
  }

  function undoLastBatch() {
    setError("");
    if (!lastBatch.length) return;

    const thisPackId = packId;

    const nextCalled = called.slice(0, Math.max(0, called.length - lastBatch.length));
    const nextRemaining = [...lastBatch, ...remaining];

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: poolItems,
      remaining: nextRemaining,
      called: nextCalled,
      lastBatch: [],
    };

    void saveProgress(nextState,"Undid the last batch.");
  }

  function resetGame() {
    setError("");

    const thisPackId = packId;

    if (poolItems.length < 24) {
      setError("Pool too small. Need at least 24 unique items.");
      return;
    }

    const nextRound=live===true && winnerIds.length>0;
    const prompt=nextRound ? "Open the next round? The winning cards will sit out for the rest of this game. All other cards and links stay the same." : "Clear all calls and reshuffle this game?";
    if (called.length && !window.confirm(prompt)) return;
    const reshuffled = shuffle(poolItems);

    const nextState: CallerState = {
      packId: thisPackId,
      savedAt: Date.now(),
      pool: poolItems,
      remaining: reshuffled,
      called: [],
      lastBatch: [],
    };

    void saveProgress(nextState,nextRound ? "Next round opened. Winning cards are retired." : "Round reset and reshuffled.",undefined,nextRound);
  }

  // Clamp only on blur (mobile-friendly)
  function onDrawCountBlur() {
    const n = Number.parseInt(drawCountInput, 10);
    if (!Number.isFinite(n)) {
      setDrawCountInput(live ? "1" : "10");
      return;
    }
    const clamped = Math.max(1, Math.min(50, n));
    setDrawCountInput(String(clamped));
  }

  const winnersHref = `/winners/${encodeURIComponent(packId)}`;
  if (opening || !packId || !poolItems.length || live===null) return (
    <main style={{maxWidth:700,margin:"2rem auto",padding:16,fontFamily:"system-ui"}}>
      <h1>Bingo Caller</h1>
      <a href="/?nosplash=1">Back to Generator</a>
      {opening ? <p role="status">Opening game…</p> : <>
        <p>{error || "Create a card pack first, or enter the ID of an existing game to open it."}</p>
        {error && packId && <button onClick={()=>setRetry(n=>n+1)}>Retry game</button>}
        <form action="/caller">
          <label htmlFor="open-pack">Game ID</label>{" "}
          <input id="open-pack" name="pack" value={packInput} onChange={e=>setPackInput(e.target.value.trim())} placeholder="pack_…" required />{" "}
          <button type="submit">Open game</button>
        </form>
      </>}
    </main>
  );

  return (
    <div
      style={{
        maxWidth: 820,
        margin: "0 auto",
        padding: 16,
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial",
      }}
    >
      <header style={{marginBottom:16}}>
        <h1 style={{margin:"0 0 8px",fontSize:34}}>Caller</h1>
        <nav aria-label="Game navigation" style={row}>
          <a href="/?nosplash=1">Generator</a>
          <span aria-hidden="true">·</span>
          <a href={winnersHref}>Digital Cards &amp; Winners</a>
        </nav>
        <p style={{fontSize:13,margin:"8px 0 0"}}>{gameTitle || packId}</p>
      </header>

      {needsReload && <button type="button" style={action} onClick={()=>setRetry(n=>n+1)}>Reload calls</button>}

      {endedAt && <p role="status" style={{background:"#edf7ee",padding:12,borderRadius:10}}>
        <strong>Game ended.</strong> The original cards and final calls are still available.
      </p>}
      {winnerIds.length>0 && <section role="alert" style={{position:"sticky",top:8,zIndex:5,padding:16,marginBottom:16,borderRadius:14,border:"2px solid #a16207",background:"#fef3c7",color:"#422006",overflowWrap:"anywhere"}}>
        <h2 style={{margin:"0 0 6px"}}>{endedAt ? "Final bingo results" : "BINGO! Calling paused"}</h2>
        <p style={{margin:"0 0 8px"}}>{PATTERNS[pattern]}{called.at(-1)?` • Winning call: ${called.at(-1)}`:""}</p>
        <ul style={{margin:"0 0 8px",paddingLeft:22}}>{winnerIds.map(id=>{
          let name=winnerNames[id];
          if(!name && hostKey && typeof window!=="undefined") {
            try {name=JSON.parse(localStorage.getItem(`grower-bingo:assign:${packId}:${id}`)||"null")?.assignedTo?.trim();} catch {}
          }
          return <li key={id}><strong>{name || "No name assigned"}</strong> <span>(Card {id})</span></li>;
        })}</ul>
        {winnerIds.length>1 && <p><strong>Tie on the same call.</strong> {tieNoticeText(tieNotice)}</p>}
        {!endedAt && (!live || hostKey) && <>
          <p>Open another round with the same pack. The winning cards sit out; all other cards can still win.</p>
          <div style={row}>
            <button type="button" style={action} disabled={!!cannotDraw} onClick={resetGame}>Open next round</button>
            {live && <button type="button" style={endAction} disabled={!!cannotDraw} onClick={() => void endGame()}>End Game</button>}
          </div>
        </>}
      </section>}
      <section style={{border:"1px solid #e5e7eb",borderRadius:12,padding:16,display:"grid",gap:14}}>
        {!endedAt && winnerIds.length===0 && <>
          {live && called.length===0 && <label style={{display:"grid",gap:6,fontWeight:700,maxWidth:300}}>Winning pattern
            <select value={pattern} disabled={!!cannotDraw} onChange={e=>{
              if(!isPattern(e.target.value)) return;
              setError("");
              void saveProgress({packId,pool:poolItems,remaining,called,lastBatch,savedAt:Date.now()},"Winning pattern updated.",e.target.value);
            }} style={{padding:10,maxWidth:"100%",fontSize:16}}>
              {Object.entries(PATTERNS).map(([id,label])=><option key={id} value={id}>{label}</option>)}
            </select>
          </label>}
          {live && called.length>0 && <div>Pattern: <strong>{PATTERNS[pattern]}</strong></div>}
          {bundledCount>0 && <p style={{margin:0}}>{bundleLocked ? "Card list locked. Only issued bundle cards can win." : `${bundledCount} cards issued. The first call locks the list and leaves unissued cards out of play.`}</p>}
          <div>{remaining.length} remaining · {called.length} called{retiredIds.length>0 && ` · ${retiredIds.length} winning card${retiredIds.length===1?"":"s"} retired`}</div>
          <button type="button" onClick={openConfirmNextDraw} disabled={!remaining.length || !!cannotDraw}
            style={{...primaryAction,justifySelf:"start",minWidth:150,opacity:!remaining.length || cannotDraw ? .55 : 1}}>Next draw</button>
        </>}

        {!endedAt && statusMsg && <div role="status" style={{fontSize:13,color:"#475569"}}>{statusMsg}</div>}
        {error && <div role="alert" style={{color:"#b91c1c",fontWeight:700}}>{error}</div>}

        {(!endedAt && (!live || hostKey)) && <details>
          <summary style={{cursor:"pointer",fontWeight:650}}>More caller tools</summary>
          <div style={{display:"grid",gap:12,marginTop:12}}>
            <label style={{display:"grid",gap:4,maxWidth:220}}>Draw count (per click)
              <input value={drawCountInput} onChange={e=>setDrawCountInput(e.target.value)} onBlur={onDrawCountBlur}
                inputMode="numeric" style={{padding:10,borderRadius:9,border:"1px solid #cbd5e1",fontSize:16}} />
              <small>1 to 50</small>
            </label>
            <div style={row}>
              <button type="button" style={action} onClick={undoLastBatch} disabled={!lastBatch.length || !!cannotDraw}>Undo last batch</button>
              {!winnerIds.length && <button type="button" style={action} onClick={resetGame} disabled={!!cannotDraw}>Reset round</button>}
              {live && !winnerIds.length && <button type="button" style={endAction} onClick={() => void endGame()} disabled={!!cannotDraw}>End Game</button>}
            </div>
            {!live && <div>
              <label style={{display:"grid",gap:5}}>Caller pool ({uniqueCount} items)
                <textarea value={poolText} onChange={e=>setPoolText(e.target.value)} rows={6}
                  style={{width:"100%",padding:10,border:"1px solid #cbd5e1",borderRadius:9,fontSize:16}}/>
              </label>
              <button type="button" style={action} onClick={handleSavePoolAndReshuffle} disabled={!!cannotDraw}>Save pool and reshuffle</button>
            </div>}
            <details>
              <summary style={{cursor:"pointer"}}>Progress backup</summary>
              <p style={{fontSize:13}}>Last saved on this browser: {formatSavedAt(lastSavedAt)}.</p>
              {live ? <p style={{fontSize:13}}>To call from another device, copy the private host link from the Generator.</p> : null}
              <button type="button" style={action} onClick={exportProgress}>Download progress</button>
              {!live && <label style={{display:"grid",gap:5,marginTop:8}}>Import progress
                <input type="file" disabled={!!cannotDraw} accept=".json,application/json" onChange={e=>{
                  const file=e.target.files?.[0];e.currentTarget.value="";if(file) void importProgress(file);
                }} />
              </label>}
            </details>
          </div>
        </details>}

          <div style={{ borderTop: "1px solid #e5e7eb", paddingTop: 14 }}>
            <div style={{ fontWeight: 800, fontSize: 18, marginBottom: 10 }}>Called items (latest first)</div>
            <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 12 }}>
              {called.length === 0 ? (
                <div style={{ color: "#6b7280" }}>No calls yet.</div>
              ) : (
                <ol style={{ margin: 0, paddingLeft: 22 }}>
                  {[...called].reverse().map((item, idx) => (
                    <li key={`${item}-${idx}`}>{item}</li>
                  ))}
                </ol>
              )}
            </div>
          </div>
      </section>

      {/* confirm modal */}
      {confirmOpen ? (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
            zIndex: 50,
          }}
        >
          <div style={{ width: "100%", maxWidth: 520, background: "white", borderRadius: 16, padding: 16, border: "1px solid #e5e7eb" }}>
            <div style={{ fontSize: 20, fontWeight: 900, marginBottom: 8 }}>Confirm next draw</div>
            <div style={{ color: "#374151", marginBottom: 12 }}>
              You are about to draw <b>{confirmCount}</b> item{confirmCount === 1 ? "" : "s"}.
              This will be saved under pack <b>{packId}</b>.
            </div>

            {bundledCount>0 && !bundleLocked && <p>Starting now locks the issued cards. Cards that weren’t handed out can’t win.</p>}
            {!live && confirmPreview.length ? (
              <div style={{ border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, marginBottom: 12 }}>
                <div style={{ fontWeight: 800, marginBottom: 6 }}>Preview (first up)</div>
                <ol style={{ margin: 0, paddingLeft: 22 }}>
                  {confirmPreview.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ol>
                {confirmCount > confirmPreview.length ? (
                  <div style={{ marginTop: 8, color: "#6b7280", fontSize: 12 }}>
                    Plus {confirmCount - confirmPreview.length} more...
                  </div>
                ) : null}
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button
                onClick={() => setConfirmOpen(false)}
                style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #111827", background: "white", cursor: "pointer" }}
              >
                Cancel
              </button>
              <button
                onClick={doNextDrawConfirmed} disabled={!!cannotDraw || winnerIds.length>0}
                style={{ padding: "10px 14px", borderRadius: 10, border: "1px solid #111827", background: "#111827", color: "white", cursor: "pointer" }}
              >
                Draw now
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
      }
