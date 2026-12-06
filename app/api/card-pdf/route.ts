// app/api/card-pdf/route.ts
import React from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { printableArtwork } from "@/lib/printArtwork";
import { getDb } from "@/lib/firebaseAdmin";
import { validPackId } from "@/lib/hostSession";

import SingleCardPdf from "@/pdf/SingleCardPdf";

export const runtime = "nodejs";

type BingoCard = {
  id: string;
  grid: string[][];
};

type Body = {
  title?: string;
  sponsorName?: string;
  bannerImageUrl?: string; // expects "/banners/current.png"
  tieNotice?:string;
  sponsorLogoUrl?: string;
  card?: BingoCard;
  packId?: string;
  cardId?: string;
};

function sanitizeFilename(name: string) {
  return (name || "bingo-card")
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 120);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;

    if (validPackId(body.packId) && typeof body.cardId === "string") {
      const saved = (await getDb().collection("bingoPacks").doc(body.packId).get()).data();
      const entry = saved?.cards?.find((c: {id: string}) => c.id === body.cardId);
      if (!entry) return Response.json({error:"Card not found."},{status:404});
      const grid=Array.from({length:entry.size},(_,i)=>entry.gridFlat.slice(i*entry.size,(i+1)*entry.size));
      Object.assign(body,{card:{id:entry.id,grid},title:saved?.title,sponsorName:saved?.sponsorName,
        bannerImageUrl:saved?.bannerImageUrl,sponsorLogoUrl:saved?.sponsorLogoUrl,tieNotice:saved?.tieNotice});
    }
    if (!body?.card?.id || !Array.isArray(body.card.grid) || body.card.grid.length > 5 ||
      body.card.grid.some(row=>!Array.isArray(row)||row.length>5||row.some(cell=>typeof cell!=="string"||cell.length>1000))) {
      return Response.json({ error: "Missing or invalid card payload" }, { status: 400 });
    }

    const bannerDataUri = await printableArtwork(body.bannerImageUrl || "/banners/current.png");

    const doc = React.createElement(SingleCardPdf as any, {
      title: body.title || "Bingo Card",
      sponsorName: body.sponsorName || "",
      bannerImageUrl: bannerDataUri || "",
      sponsorLogoUrl: await printableArtwork(body.sponsorLogoUrl) || "",
      card: body.card,
      tieNotice:body.tieNotice,
    });

    const buffer = await renderToBuffer(doc);

    const filename = `${sanitizeFilename(body.title || "bingo-card")}-${sanitizeFilename(body.card.id)}.pdf`;

    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    console.error("Single-card PDF failed",err?.code || err?.name);
    return Response.json({error:"Couldn’t create the card PDF. Try again."},{status:500});
  }
}
