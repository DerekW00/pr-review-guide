import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CardTextError, parseCardFile, plainLine, type Card } from "@prg/core";
import { isMissingFile, UserError } from "./errors.js";

export const CARDS_DIR = fileURLToPath(new URL("../../../cards", import.meta.url));

async function readCard(dir: string, name: string): Promise<Card> {
  const what = `card file ${plainLine(name)}`;
  let source: string;
  try {
    source = await readFile(join(dir, name), "utf8");
  } catch {
    throw new UserError(`cannot read ${what}`);
  }
  let card: Card;
  try {
    card = parseCardFile(source);
  } catch (error) {
    if (!(error instanceof CardTextError)) throw error;
    throw new UserError(`${what} is not valid: ${error.message}`);
  }
  if (`${card.id}.md` !== name) {
    throw new UserError(`${what} is not valid: id: "${card.id}" is not the file name`);
  }
  return card;
}

export async function readCards(dir: string): Promise<ReadonlyMap<string, Card>> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (error) {
    if (isMissingFile(error)) return new Map();
    throw new UserError(`cannot read the cards folder ${plainLine(dir)}`);
  }
  const cards = new Map<string, Card>();
  for (const name of names.filter((each) => each.endsWith(".md")).sort()) {
    const card = await readCard(dir, name);
    cards.set(card.id, card);
  }
  return cards;
}
