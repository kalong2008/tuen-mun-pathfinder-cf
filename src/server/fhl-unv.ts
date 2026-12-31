const FHL_QB = "https://bible.fhl.net/api/qb.php";
const FHL_VERSION = "unv";

const BOOKS: Record<string, { bid: number; name: string }> = {
  GEN: { bid: 1, name: "創世記" },
  EXO: { bid: 2, name: "出埃及記" },
  LEV: { bid: 3, name: "利未記" },
  NUM: { bid: 4, name: "民數記" },
  DEU: { bid: 5, name: "申命記" },
  JOS: { bid: 6, name: "約書亞記" },
  JDG: { bid: 7, name: "士師記" },
  RUT: { bid: 8, name: "路得記" },
  "1SA": { bid: 9, name: "撒母耳記上" },
  "2SA": { bid: 10, name: "撒母耳記下" },
  "1KI": { bid: 11, name: "列王紀上" },
  "2KI": { bid: 12, name: "列王紀下" },
  "1CH": { bid: 13, name: "歷代志上" },
  "2CH": { bid: 14, name: "歷代志下" },
  EZR: { bid: 15, name: "以斯拉記" },
  NEH: { bid: 16, name: "尼希米記" },
  EST: { bid: 17, name: "以斯帖記" },
  JOB: { bid: 18, name: "約伯記" },
  PSA: { bid: 19, name: "詩篇" },
  PRO: { bid: 20, name: "箴言" },
  ECC: { bid: 21, name: "傳道書" },
  SNG: { bid: 22, name: "雅歌" },
  ISA: { bid: 23, name: "以賽亞書" },
  JER: { bid: 24, name: "耶利米書" },
  LAM: { bid: 25, name: "耶利米哀歌" },
  EZK: { bid: 26, name: "以西結書" },
  DAN: { bid: 27, name: "但以理書" },
  HOS: { bid: 28, name: "何西阿書" },
  JOL: { bid: 29, name: "約珥書" },
  AMO: { bid: 30, name: "阿摩司書" },
  OBA: { bid: 31, name: "俄巴底亞書" },
  JON: { bid: 32, name: "約拿書" },
  MIC: { bid: 33, name: "彌迦書" },
  NAM: { bid: 34, name: "那鴻書" },
  HAB: { bid: 35, name: "哈巴谷書" },
  ZEP: { bid: 36, name: "西番雅書" },
  HAG: { bid: 37, name: "哈該書" },
  ZEC: { bid: 38, name: "撒迦利亞書" },
  MAL: { bid: 39, name: "瑪拉基書" },
  MAT: { bid: 40, name: "馬太福音" },
  MRK: { bid: 41, name: "馬可福音" },
  LUK: { bid: 42, name: "路加福音" },
  JHN: { bid: 43, name: "約翰福音" },
  ACT: { bid: 44, name: "使徒行傳" },
  ROM: { bid: 45, name: "羅馬書" },
  "1CO": { bid: 46, name: "哥林多前書" },
  "2CO": { bid: 47, name: "哥林多後書" },
  GAL: { bid: 48, name: "加拉太書" },
  EPH: { bid: 49, name: "以弗所書" },
  PHP: { bid: 50, name: "腓立比書" },
  COL: { bid: 51, name: "歌羅西書" },
  "1TH": { bid: 52, name: "帖撒羅尼迦前書" },
  "2TH": { bid: 53, name: "帖撒羅尼迦後書" },
  "1TI": { bid: 54, name: "提摩太前書" },
  "2TI": { bid: 55, name: "提摩太後書" },
  TIT: { bid: 56, name: "提多書" },
  PHM: { bid: 57, name: "腓利門書" },
  HEB: { bid: 58, name: "希伯來書" },
  JAS: { bid: 59, name: "雅各書" },
  "1PE": { bid: 60, name: "彼得前書" },
  "2PE": { bid: 61, name: "彼得後書" },
  "1JN": { bid: 62, name: "約翰一書" },
  "2JN": { bid: 63, name: "約翰二書" },
  "3JN": { bid: 64, name: "約翰三書" },
  JUD: { bid: 65, name: "猶大書" },
  REV: { bid: 66, name: "啟示錄" },
};

export type FhlPassage = {
  citation: string;
  passage: string;
};

type PassageRef = {
  book: string;
  startChap: number;
  startVerse: number;
  endChap: number;
  endVerse: number;
};

type FhlVerse = {
  chap: number;
  sec: number;
  bible_text: string;
};

type FhlQbResponse = {
  status?: string;
  record?: FhlVerse[];
};

export function citationFromPassageId(passageId: string): string | null {
  const ref = parsePassageId(passageId);
  return ref ? citationFor(ref) : null;
}

export async function fetchFhlUnv(passageId: string): Promise<FhlPassage | null> {
  const ref = parsePassageId(passageId);
  if (!ref) return null;
  const book = BOOKS[ref.book];
  if (!book) return null;

  const verses =
    ref.startChap === ref.endChap
      ? await fetchChapterVerses(book.bid, ref.startChap, verseRange(ref.startVerse, ref.endVerse))
      : await fetchSpanVerses(book.bid, ref);

  const passage = verses
    .map((verse) => cleanFhlText(verse.bible_text))
    .filter(Boolean)
    .join("");
  if (!passage) return null;
  return { citation: citationFor(ref), passage };
}

function parsePassageId(passageId: string): PassageRef | null {
  const match = passageId
    .trim()
    .toUpperCase()
    .match(
      /^([1-3]?[A-Z]{2,3})\.(\d+)\.(\d+)(?:-(?:([1-3]?[A-Z]{2,3})\.)?(?:(\d+)\.)?(\d+))?$/,
    );
  if (!match) return null;
  const book = match[1] ?? "";
  if (!BOOKS[book]) return null;
  const startChap = Number(match[2]);
  const startVerse = Number(match[3]);
  const endBook = match[4] ?? book;
  const endChap = match[5] ? Number(match[5]) : startChap;
  const endVerse = match[6] ? Number(match[6]) : startVerse;
  if (endBook !== book) return null;
  if (![startChap, startVerse, endChap, endVerse].every((value) => Number.isInteger(value) && value > 0)) {
    return null;
  }
  if (endChap < startChap || (endChap === startChap && endVerse < startVerse)) return null;
  return { book, startChap, startVerse, endChap, endVerse };
}

function citationFor(ref: PassageRef): string {
  const name = BOOKS[ref.book]?.name ?? ref.book;
  if (ref.startChap === ref.endChap && ref.startVerse === ref.endVerse) {
    return `${name} ${ref.startChap}:${ref.startVerse}`;
  }
  if (ref.startChap === ref.endChap) {
    return `${name} ${ref.startChap}:${ref.startVerse}-${ref.endVerse}`;
  }
  return `${name} ${ref.startChap}:${ref.startVerse}-${ref.endChap}:${ref.endVerse}`;
}

function verseRange(start: number, end: number): string {
  return start === end ? String(start) : `${start}-${end}`;
}

function cleanFhlText(text: string): string {
  return text.replace(/\u3000/g, "").replace(/\s+/g, "").trim();
}

async function fetchSpanVerses(bid: number, ref: PassageRef): Promise<FhlVerse[]> {
  const verses: FhlVerse[] = [];
  for (let chap = ref.startChap; chap <= ref.endChap; chap += 1) {
    const chapter = await fetchChapterVerses(bid, chap);
    for (const verse of chapter) {
      if (chap === ref.startChap && verse.sec < ref.startVerse) continue;
      if (chap === ref.endChap && verse.sec > ref.endVerse) continue;
      verses.push(verse);
    }
  }
  return verses;
}

async function fetchChapterVerses(bid: number, chap: number, sec?: string): Promise<FhlVerse[]> {
  const url = new URL(FHL_QB);
  url.searchParams.set("bid", String(bid));
  url.searchParams.set("chap", String(chap));
  url.searchParams.set("version", FHL_VERSION);
  url.searchParams.set("gb", "0");
  if (sec) url.searchParams.set("sec", sec);

  const response = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`FHL 和合本 responded ${response.status}`);
  }
  const body = (await response.json()) as FhlQbResponse;
  if (body.status !== "success" || !body.record?.length) {
    throw new Error("FHL 和合本 verse text was missing");
  }
  return body.record;
}
