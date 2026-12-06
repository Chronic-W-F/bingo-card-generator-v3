export const TIE_NOTICE_LIMIT=240;
export const DEFAULT_TIE_NOTICE="If two or more players tie on the same call, the host will announce them and run an Any Line playoff with one fresh card per tied player. The playoff winner gets that round’s prize. Any consolation prize will be announced before the round.";
export function tieNoticeText(value:unknown):string {
  return (typeof value==="string"?value.replace(/\s+/g," ").trim().slice(0,TIE_NOTICE_LIMIT):"") || DEFAULT_TIE_NOTICE;
}