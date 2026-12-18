/**
 * Checks of the collection definitions (src/lib/collections.ts). Pure: no
 * database. Run: npm run local:check. Guards that adding a collection does
 * not change how Rumbo a Egghead cards are read, drawn or typed.
 */
import {
  COLLECTIONS,
  albumSections,
  cardCodeError,
  cardInfo,
  codePrefixes,
  exampleSpecial,
  isValidCardCode,
  normalizeCardCode,
  shinyLabel,
} from "../src/lib/collections";

let failures = 0;

function ok(name: string, cond: boolean, detail = "") {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

// --- Rumbo a Egghead stays as it was
const egg = "rumbo-a-egghead";
ok("Egghead has 204 cards", COLLECTIONS[egg].codes.length === 204);
const c6 = cardInfo(egg, "6");
ok("Egghead chrome 6 is gold, no named kind", c6.chrome && c6.look === "gold" && c6.kind === null);
const f3 = cardInfo(egg, "F3");
ok("Egghead F3 is a silver special", f3.special && f3.look === "silver" && f3.kind === null);
const plain = cardInfo(egg, "7");
ok("Egghead 7 is a plain card", plain.look === null && !plain.chrome && plain.kind === null);
ok("Egghead set 1–4 keeps its pieces", cardInfo(egg, "2").piece?.size === 4);
ok(
  "Egghead keypad keeps only F",
  codePrefixes(egg).length === 1 && codePrefixes(egg)[0].key === "F",
);
ok("Egghead hints keep F examples", exampleSpecial(egg, "F3") === "F3");
ok("Egghead shiny filter is still Cromadas", shinyLabel(egg) === "Cromadas");
const eggSections = albumSections(egg, COLLECTIONS[egg].codes);
ok(
  "Egghead album: cards, then Especiales",
  eggSections.length === 2 &&
    eggSections[0].title === "Cartas" &&
    eggSections[0].codes.length === 177 &&
    eggSections[1].title === "Especiales" &&
    eggSections[1].codes.length === 27,
);
ok("Egghead rejects G3", !isValidCardCode(egg, "G3"));
ok("normalizing is unchanged", normalizeCardCode(" f07 ") === "F7" && normalizeCardCode("045") === "45");

// --- Great Age of Pirates
const gaop = "great-age-of-pirates";
const codes = COLLECTIONS[gaop].codes;
ok("GAoP has the 250 album cards", codes.length === 250, String(codes.length));
ok("GAoP codes are unique", new Set(codes).size === codes.length);
ok("GAoP 1 and 250 exist", isValidCardCode(gaop, "1") && isValidCardCode(gaop, "250"));
ok(
  "GAoP has no inserts, parallels or F specials",
  ["251", "G3", "B2", "C12", "R12", "F3"].every((c) => !isValidCardCode(gaop, c)),
);
ok("GAoP 12 is a plain card", cardInfo(gaop, "12").look === null);
ok("GAoP 1 is chase foil", cardInfo(gaop, "1").kind?.name === "Chase foil");
ok("GAoP 201 is chase rainbow", cardInfo(gaop, "201").kind?.short === "Chase");
ok("GAoP keypad has no letter keys", codePrefixes(gaop).length === 0);
const gSections = albumSections(gaop, codes);
ok(
  "GAoP album is one group of 250",
  gSections.length === 1 && gSections[0].codes.length === 250,
  gSections.map((s) => `${s.title}:${s.codes.length}`).join(", "),
);
ok("GAoP explains its codes", cardCodeError(gaop, "C12") === "El C12 no existe. Del 1 al 250.");

console.log(failures === 0 ? "\nAll collection checks passed." : `\n${failures} collection check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
