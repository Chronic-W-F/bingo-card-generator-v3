import { createHash, timingSafeEqual } from "node:crypto";

export function readHostKey(req: Request) {
  return req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
}

export function hasHostKey(key: string, hash: unknown) {
  return typeof hash === "string" && /^[a-f0-9]{64}$/.test(hash) &&
    timingSafeEqual(createHash("sha256").update(key).digest(), Buffer.from(hash, "hex"));
}
