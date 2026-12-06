// app/api/generate/route.ts
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {validPackId} from "@/lib/hostSession";
import {getDb} from "@/lib/firebaseAdmin";
import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { printableArtwork,validBannerUpload } from "@/lib/printArtwork";

import {tieNoticeText} from "@/lib/tieNotice";
import BingoPackPdf from "@/pdf/BingoPackPdf";
import { CENTER_LABEL,createBingoPack } from "@/lib/bingo";
import {MAX_CARDS_PER_PACK,parseCardQuantity} from "@/lib/packSafety";

// Force Node runtime (we use fs + firebase-admin)
export const runtime = "nodejs";

type ReqBody = {
  title?: string;
  sponsorName?: string;
  bannerImageUrl?: string; // "/banners/current.png" preferred
  sponsorLogoUrl?: string; // optional
  qty?: number;
  quantity?: number; // allow old/new client shapes
  items?: string[];
  deferPdf?: boolean;
  bannerUpload?: string;
  previousGameId?: string;
  tieNotice?:string;
};

function normalizeItems(items: unknown): string[] {
  if (!Array.isArray(items)) return [];
  return items.map((x) => String(x ?? "").trim()).filter(Boolean);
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

function cardsToFirestore(cards: { id: string; grid: string[][] }[]) {
  // Firestore does NOT allow nested arrays like string[][]
  // Store as flat list + size
  return cards.map((c) => {
    const size = c.grid.length;
    const gridFlat = c.grid.flat();
    return { id: c.id, size, gridFlat };
  });
}

function buildCsv(cards: { id: string; grid: string[][] }[]) {
  const header = ["card_id", ...Array.from({ length: 25 }, (_, i) => `sq_${i + 1}`)].join(",");
  const rows = cards.map((c) => {
    const flat = c.grid.flat().map((x) => `"${String(x).replace(/"/g, '""')}"`);
    return [`"${c.id}"`, ...flat].join(",");
  });
  return [header, ...rows].join("\n");
}

function newPackId() {
  try {
    return `pack_${crypto.randomUUID().slice(0, 12)}`;
  } catch {
    return `pack_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ReqBody;

    const tieNotice=tieNoticeText(body.tieNotice);
    const title = String(body.title ?? "").trim().slice(0,150) || "Harvest Heroes Bingo";
    const sponsorName = String(body.sponsorName ?? "").trim().slice(0,150);

    // Store the PUBLIC banner path in Firestore so phones can render it
    const imageLink = /^\/(?:banners)\/[A-Za-z0-9_-]+\.(?:png|jpe?g)$/i.test(String(body.bannerImageUrl)) ? String(body.bannerImageUrl) : "/banners/current.png";
    if (body.bannerUpload && !validBannerUpload(body.bannerUpload)) {
      return NextResponse.json({ok:false,error:"Upload a smaller JPEG banner and try again."},{status:400});
    }
    const bannerImageUrl = validBannerUpload(body.bannerUpload) ? body.bannerUpload : imageLink;
    const sponsorLogoUrl = /^https:\/\//i.test(String(body.sponsorLogoUrl)) ? String(body.sponsorLogoUrl).slice(0,1000) : "";

    const qty = parseCardQuantity(body.qty ?? body.quantity ?? 25);
    if (qty === null) {
      return NextResponse.json({ok:false,error:`Enter a whole number from 1 to ${MAX_CARDS_PER_PACK}.`},{status:400});
    }

    const items = uniqCaseSensitive(normalizeItems(body.items))
      .filter(item => !["free",CENTER_LABEL.toLowerCase()].includes(item.toLowerCase()));
    if (items.length>500 || items.some(item=>item.length>65)) {
      return NextResponse.json({ok:false,error:"Use up to 500 square labels, each 65 characters or fewer."},{status:400});
    }

    if (items.length < 24) {
      return NextResponse.json(
        { ok: false, error: `Need at least 24 pool items. Got ${items.length}.` },
        { status: 400 }
      );
    }

    const db = getDb();
    if (body.previousGameId !== undefined) {
      if (!validPackId(body.previousGameId)) {
        return NextResponse.json({ok:false,error:"Invalid previous game."},{status:400});
      }
      const previous = (await db.collection("bingoPacks").doc(body.previousGameId).collection("live").doc("round").get()).data();
      if (previous && !previous.endedAt) {
        return NextResponse.json({ok:false,error:"End the current game in Caller before creating a new pack."},{status:409});
      }
    }
    const cardsPack = createBingoPack(items, qty);
    cardsPack.cards = cardsPack.cards.map(card=>({...card,id:randomUUID()}));

    const forcedPackId = newPackId();
    const forcedCreatedAt = Date.now();

    // New clients save the playable game first and render PDFs on demand.
    let pdfBase64: string | undefined;
    if (!body.deferPdf) {
      const pdfElement = React.createElement(BingoPackPdf as any, {
        cards: cardsPack.cards,title,sponsorName,tieNotice,bannerImageUrl:await printableArtwork(bannerImageUrl),
      });
      pdfBase64 = (await renderToBuffer(pdfElement)).toString("base64");
    }
    const csv = buildCsv(cardsPack.cards);

    // Save pack to Firestore

    const firestorePack = {
      packId: forcedPackId,
      createdAt: forcedCreatedAt,
      title,
      sponsorName,
      tieNotice,

      // ✅ NEW: persist these so digital cards match PDF week-to-week
      bannerImageUrl,   // keep PUBLIC url/path here
      sponsorLogoUrl,

      usedItems: cardsPack.usedItems ?? [],
      weeklyPool: cardsPack.weeklyPool ?? [],
      cards: cardsToFirestore(cardsPack.cards),
    };

    if (Buffer.byteLength(JSON.stringify(firestorePack)) > 850_000) {
      return NextResponse.json({ok:false,error:"This pack is too large. Use fewer cards or a smaller banner."},{status:400});
    }

    const hostKey = randomBytes(32).toString("base64url");
    const packRef = db.collection("bingoPacks").doc(forcedPackId);
    const batch = db.batch();
    batch.create(packRef, firestorePack);
    batch.create(packRef.collection("live").doc("round"), {
      hostHash: createHash("sha256").update(hostKey).digest("hex"),
      allowed: firestorePack.usedItems,
      tieNotice,
      called: [], winnerIds: [], winnerNames: {}, revision: 0, pattern: "blackout",
    });
    await batch.commit();

    return NextResponse.json({
      ok: true,
      hostKey,
      pdfBase64,
      csv,
      createdAt: forcedCreatedAt,
      requestKey: forcedPackId,
      usedItems: cardsPack.usedItems ?? [],
      cardsPack: {
        packId: forcedPackId,
        createdAt: forcedCreatedAt,
        title,
        sponsorName,
        tieNotice,

        // Keep custom artwork out of the browser’s full-pack cache.
        bannerImageUrl:body.deferPdf && bannerImageUrl.startsWith("data:") ? undefined : bannerImageUrl,
        hasCustomBanner:bannerImageUrl.startsWith("data:"),
        sponsorLogoUrl,

        cards: cardsPack.cards,
      },
    }, {headers:{"Cache-Control":"no-store"}});
  } catch (e: any) {
    console.error("Bingo generation failed",e?.code || e?.name);
    return NextResponse.json({ok:false,error:"Couldn’t save the game. Please try again."},{status:500});
  }
}
