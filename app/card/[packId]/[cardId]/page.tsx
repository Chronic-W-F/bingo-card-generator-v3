// app/card/[packId]/[cardId]/page.tsx
"use client";

import React, { use,useEffect, useMemo, useState } from "react";
import {TieNoticeGate} from "@/app/components/TieNoticeGate";
import {tieNoticeText} from "@/lib/tieNotice";
import Image from "next/image";
import {useLiveCalls} from "@/lib/useLiveCalls";
import {cellHighlight,PATTERNS} from "@/lib/liveCalls";
import { getCompactIcon } from "@/lib/compactIcons";
import { getSquareArt } from "@/lib/squareArt";

type BingoCard = {
  id: string;
  grid: string[][];
};

type CardsPack = {
  packId: string;
  createdAt: number;
  title?: string;
  sponsorName?: string;
  tieNotice?:string;
  bannerImageUrl?: string;
  sponsorLogoUrl?: string;
  hasCustomBanner?: boolean;
  cards: BingoCard[];
};

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function packStorageKey(packId: string) {
  return `grower-bingo:pack:${packId}`;
}

function loadPackFromLocalStorage(packId: string, cardId: string): CardsPack | null {
  try {
    const read = (key: string) => safeJsonParse<CardsPack>(window.localStorage.getItem(key));
    const card = read(`grower-bingo:card:${packId}:${cardId}`);
    if (card?.cards?.some(c => c.id === cardId)) return card;
    const pack = read(packStorageKey(packId));
    return pack?.cards?.some(c => c.id === cardId) && !(pack.hasCustomBanner && !pack.bannerImageUrl) ? pack : null;
  } catch { return null; }
}

async function fetchPackFromApi(packId: string, cardId: string): Promise<CardsPack> {
  const res = await fetch(`/api/packs/${encodeURIComponent(packId)}?card=${encodeURIComponent(cardId)}`, {
    cache: "no-store", signal: AbortSignal.timeout(12000),
  });
  if (res.status === 404) throw new Error("This card wasn’t found. Check the link with your host.");
  if (!res.ok) throw new Error("Could not load this card.");
  const {pack} = await res.json();
  const card = pack?.cards?.find((c: BingoCard) => c.id === cardId);
  if (!card) throw new Error("This card wasn’t found. Check the link with your host.");
  // Keep only this card. Never replace the host’s cached full pack.
  return {...pack, cards:[card]};
}

function marksKey(packId: string, cardId: string) {
  return `grower-bingo:marks:${packId}:${cardId}`;
}

function loadMarks(packId: string, cardId: string): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(marksKey(packId, cardId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, boolean>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveMarks(packId: string, cardId: string, marks: Record<string, boolean>) {
  try {
    window.localStorage.setItem(marksKey(packId, cardId), JSON.stringify(marks));
  } catch {}
}

function cellKey(r: number, c: number) {
  return `${r}_${c}`;
}

export default function CardPage({
  params,
}: {
  params: Promise<{ packId: string; cardId: string }>;
}) {
  const route=use(params);
  const packId=route.packId.trim();
  const cardId=route.cardId.trim();

  const live=useLiveCalls(packId);
  const callSet=useMemo(()=>new Set(live.called),[live.called]);
  const [pack, setPack] = useState<CardsPack | null>(null);
  const [card, setCard] = useState<BingoCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");
  const [marks, setMarks] = useState<Record<string, boolean>>({});
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  useEffect(() => {
    if (!packId || !cardId) return;
    setMarks(loadMarks(packId, cardId));
  }, [packId, cardId]);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setLoading(true);
      setError("");

      if (!packId || !cardId) {
        setError("Missing packId or cardId.");
        setLoading(false);
        return;
      }

      const local = loadPackFromLocalStorage(packId, cardId);
      if (local) {
        setPack(local);
        setCard(local.cards.find(c => c.id === cardId)!);
        setLoading(false);
        return;
      }
      try {
        const remote = await fetchPackFromApi(packId, cardId);
        if (cancelled) return;
        try { localStorage.setItem(`grower-bingo:card:${packId}:${cardId}`, JSON.stringify(remote)); } catch {}
        setPack(remote);
        setCard(remote.cards[0]);
      } catch (error) {
        if (!cancelled) setError(error instanceof Error && error.name === "Error" ? error.message : "The card took too long to load. Check your connection and retry.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [packId, cardId, retry]);

  const title = pack?.title || "Harvest Heroes Bingo";
  const sponsorName = pack?.sponsorName || "Joe’s Grows";
  const bannerUrl = pack?.bannerImageUrl || "/banners/current.png";

  const size = card?.grid?.length || 5;
  const center = Math.floor(size / 2);

  const grid = useMemo<string[][]>(() => {
    return card?.grid || Array.from({ length: 5 }, () => Array(5).fill(""));
  }, [card]);

  function toggleMark(r: number, c: number) {
    if ((r === center && c === center) || callSet.has(grid[r]?.[c])) return;
    const k = cellKey(r, c);

    setMarks((prev) => {
      const next = { ...prev, [k]: !prev[k] };
      saveMarks(packId, cardId, next);
      return next;
    });
  }

  function clearMarks() {
    setMarks({});
    saveMarks(packId, cardId, {});
  }

  if (loading) return <div style={{ padding: 16 }}>Loading card…</div>;
  if (error || !pack || !card)
    return <div style={{padding:16}}><p role="alert">{error || "Error loading card."}</p><button type="button" onClick={() => setRetry(n => n + 1)}>Retry card</button></div>;

  return (
    <TieNoticeGate key={`${packId}/${cardId}`} notice={pack.tieNotice}>
    <div
      style={{
        minHeight: "100dvh",
        position: "relative",
        backgroundColor: "#090c0d",
        padding: 12,
        fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial",
      }}
    >
      <div
        aria-hidden="true"
        data-card-background
        style={{
          position:"absolute",
          inset:"104px 0 auto",
          height:"max(430px, 56.28vw)",
          backgroundImage:'linear-gradient(180deg, #090c0d 0%, rgba(9,12,13,.52) 16%, rgba(9,12,13,.58) 72%, #090c0d 100%), url("/banners/harvest-heroes-card.jpg")',
          backgroundSize:"cover",
          backgroundPosition:"center",
          pointerEvents:"none",
        }}
      />
      <div style={{ position:"relative", maxWidth: 820, margin: "0 auto" }}>
        <section aria-label="Live calls" style={{marginTop:6,marginBottom:12,borderRadius:12,background:"#14243a",color:"#fff",padding:"10px 12px"}}>
          <div style={{fontSize:13,color:"#d3dce9"}}>
            <span role="status">{live.status==="connected"?"Live calls connected":
              live.status==="manual"?"Manual card":
              live.status==="reconnecting"?"Reconnecting to live calls…":"Checking live calls…"}</span>
            {live.status==="connected" && <span> · {PATTERNS[live.pattern]}</span>}
          </div>
          {live.status!=="manual" && <div aria-live="polite" aria-atomic="true" style={{marginTop:5}}>
            {live.called.length>0 ? <>
              <div style={{fontSize:13,fontWeight:700}}>{live.endedAt?"Final call":live.status==="reconnecting"?"Last known call":"Current call"} · #{live.called.length}</div>
              <div style={{fontSize:26,lineHeight:1.18,fontWeight:900,color:"#ffdf90",overflowWrap:"anywhere"}}>{live.called.at(-1)}</div>
            </> : live.status==="connected" && <div>{live.endedAt?"No calls were made.":"Waiting for the first call."}</div>}
          </div>}
          {live.status!=="manual" && live.called.length>1 && <details style={{marginTop:6}}>
            <summary style={{cursor:"pointer",fontWeight:750,padding:"8px 0"}}>Previous calls ({live.called.length-1})</summary>
            <ol reversed start={live.called.length-1} style={{maxHeight:"min(34vh, 16rem)",overflowY:"auto",margin:"0 0 4px",paddingLeft:30,overflowWrap:"anywhere"}}>
              {live.called.slice(0,-1).reverse().map((word,index)=><li key={word} value={live.called.length-1-index} style={{padding:"3px 0"}}>{word}</li>)}
            </ol>
          </details>}
          <div style={{fontSize:13,marginTop:4}}>{live.status==="manual"?
            "Tap squares to mark your card. This game was made before live calls.":
            "Gold squares are live calls. You can still tap squares to mark them yourself."}</div>
        </section>

        {/* Banner */}
        <div style={{ display: "flex", justifyContent: "center", marginTop: 6 }}>
          <div
            style={{
              width: "min(680px, 94vw)",
              aspectRatio: "3.6 / 1",
              overflow: "hidden",
              borderRadius: 18,
              position: "relative",
              boxShadow: "0 12px 34px rgba(0,0,0,0.28)",
              background: "rgba(0,0,0,0.35)",
            }}
          >
            {bannerUrl.startsWith("/banners/") ? <Image
              src={bannerUrl}
              alt="Weekly banner"
              fill
              sizes="(max-width: 720px) 94vw, 680px"
              style={{objectFit:"contain",filter:bannerUrl==="/banners/current.png"?"brightness(0) invert(1)":undefined}}
            /> : <img
              src={bannerUrl}
              alt="Weekly banner"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "contain",
                objectPosition: "center",
                display: "block",
              }}
            />}
          </div>
        </div>

        {/* Title */}
        <div style={{ marginTop: 14 }}>
          <div style={{ color: "white", textShadow: "0 4px 14px rgba(0,0,0,0.85)" }}>
            <h1 style={{ margin: "0 0 6px 0", fontSize: 44, lineHeight: 1.05 }}>
              {title}
            </h1>
            <div style={{ fontSize: 18, fontWeight: 700 }}>Sponsor: {sponsorName}</div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>
              Card ID: <span style={{ fontWeight: 900 }}>{card.id}</span>
            </div>
          </div>

          <button
            onClick={() => setConfirmClearOpen(true)}
            style={{
              marginTop: 12,
              padding: "10px 14px",
              borderRadius: 14,
              border: "1px solid rgba(255,255,255,0.55)",
              background: "rgba(0,0,0,0.55)",
              color: "white",
              fontWeight: 800,
              textShadow: "0 2px 10px rgba(0,0,0,0.8)",
              boxShadow: "0 10px 30px rgba(0,0,0,0.25)",
              cursor: "pointer",
            }}
          >
            Clear my marks
          </button>
        </div>

        {live.retiredIds.includes(cardId) && <p role="status" style={{marginTop:12,fontWeight:700,color:"#fff",textShadow:"0 2px 6px #000"}}>
          This card already won and is out of the remaining rounds. Any other cards you have are still eligible unless they have also won.
        </p>}
        {live.endedAt && <p role="status" style={{marginTop:12,fontWeight:700,color:"#fff",textShadow:"0 2px 6px #000"}}>Game ended. This card shows the final calls.</p>}
        {live.winnerIds.length > 0 && <div role="alert" style={{position:"sticky",top:8,zIndex:10,marginTop:12,padding:14,border:"2px solid #ffcb69",borderRadius:14,background:"#362603",color:"#fff",overflowWrap:"anywhere"}}>
          <strong>{live.winnerIds.length>1 ? (live.winnerIds.includes(cardId) ? "BINGO! Your card tied!" : "BINGO! We have a tie!") : (live.winnerIds.includes(cardId) ? "BINGO! You won!" : "BINGO! We have a winner!")}</strong>
          <div>{live.winnerIds.length === 1 ? "Winning card: " : "Tied winning cards: "}{[...new Set(live.winnerIds.map(id=>live.winnerNames[id] || `Card ${id}`))].join(", ")}</div>
          {live.winnerIds.length>1 && <p style={{marginBottom:0}}>{tieNoticeText(pack.tieNotice)}</p>}
        </div>}
        {/* Grid */}
        <div style={{ marginTop: 16 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
              gap: 10,
              width: "100%",
              maxWidth: 760,
              margin: "0 auto",
            }}
          >
            {grid.map((row, r) =>
              row.map((label, c) => {
                const isCenter = r === center && c === center;
                const highlight=cellHighlight(!isCenter&&callSet.has(label),!!marks[cellKey(r,c)],isCenter);
                const marked=highlight!=="none";
                const called=highlight==="called";

                const iconSrc = getSquareArt(isCenter ? "FREE" : label) ?? (!isCenter ? getCompactIcon(label) : undefined);

                return (
                  <button
                    key={`${r}-${c}`}
                    aria-pressed={marked}
                    aria-label={isCenter?"Free square":called?`${label}: called`:label}
                    data-highlight={highlight}
                    onClick={() => toggleMark(r, c)}
                    style={{
                      aspectRatio: "1 / 1",
                      borderRadius: 12,
                      flexDirection: "column",
                      border: called ? "3px solid #ffcb69" : marked
                        ? "2px solid #10b981"
                        : "1px solid rgba(255,255,255,0.18)",
                      // ✅ always fill green when marked
                      background: called ? "#604117" : marked ? "#065f46" : "rgba(0,0,0,0.82)",
                      color: "white",
                      fontWeight: 850,
                      padding: 3,
                      lineHeight: 1.12,
                      textAlign: "center",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      position: "relative",
                      overflow: "hidden",
                      wordBreak: "normal",
                      overflowWrap: "normal",
                      boxShadow: "0 12px 30px rgba(0,0,0,0.35)",
                      cursor: "pointer",
                    }}
                  >
                    {/* Icon */}
                    {iconSrc ? (
                      <img
                        src={iconSrc}
                        decoding="async"
                        alt=""
                        aria-hidden="true"
                        style={{
                          position: "relative",
                          width: "67%",
                          height: "55%",
                          flexShrink: 0,
                          zIndex: 1,
                          objectFit: "contain",
                          objectPosition: "center",
                          opacity: 1,
                          pointerEvents: "none",
                        }}
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = "none";
                        }}
                      />
                    ) : null}

                    {/* ✅ NEW: marked overlay ABOVE the icon so icons still show but ALL squares turn green */}
                    <div
                      style={{
                        position: "absolute",
                        inset: 0,
                        // If marked: green tint overlay. If not: normal dark overlay.
                        background: called ? "rgba(112,73,16,0.65)" : marked ? "rgba(6, 95, 70, 0.72)" : "rgba(0,0,0,0.38)",
                        pointerEvents: "none",
                      }}
                    />

                    {/* Text */}
                    <div
                      style={{
                        position: "relative",
                        zIndex: 2,
                        padding: "2px 1px",
                        width: "100%",
                        fontSize: label.split(" ").some(word=>word.length>=10) ? "clamp(8px, 2.25vw, 13px)" : "clamp(9px, 2.5vw, 14px)",
                        fontWeight: 900,
                        lineHeight: 1.05,
                        textAlign: "center",
                        color: "white",
                        textShadow: "0 2px 10px rgba(0,0,0,0.9)",
                        whiteSpace: "normal",
                        overflowWrap: "break-word",
                      }}
                    >
                      {label}
                      {isCenter ? (
                        <div style={{ fontSize: "clamp(8px, 2vw, 12px)", marginTop: 1, opacity: 0.95 }}>
                          FREE
                        </div>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Confirm clear */}
      {confirmClearOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.60)",
            display: "grid",
            placeItems: "center",
            padding: 16,
            zIndex: 9999,
          }}
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            style={{
              width: "min(520px, 100%)",
              borderRadius: 18,
              border: "1px solid rgba(255,255,255,0.14)",
              background: "rgba(10, 14, 12, 0.96)",
              color: "white",
              padding: 16,
              boxShadow: "0 20px 60px rgba(0,0,0,0.6)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 18, fontWeight: 900, marginBottom: 8 }}>
              Clear all marks?
            </div>

            <div
              style={{
                fontSize: 14,
                color: "rgba(255,255,255,0.80)",
                marginBottom: 14,
              }}
            >
              This clears your manual marks. Live calls stay highlighted until the host undoes or resets them.
            </div>

            <div
              style={{
                display: "flex",
                gap: 10,
                justifyContent: "flex-end",
                flexWrap: "wrap",
              }}
            >
              <button
                onClick={() => setConfirmClearOpen(false)}
                style={{
                  padding: "10px 14px",
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.18)",
                  background: "transparent",
                  color: "white",
                  fontWeight: 800,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>

              <button
                onClick={() => {
                  clearMarks();
                  setConfirmClearOpen(false);
                }}
                style={{
                  padding: "10px 14px",
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.18)",
                  background: "rgba(185, 28, 28, 0.92)",
                  color: "white",
                  fontWeight: 900,
                  cursor: "pointer",
                }}
              >
                Clear my marks
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
    </TieNoticeGate>
  );
}
