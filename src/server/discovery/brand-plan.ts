/**
 * Fast, keyword-only matching of local businesses against a creator's
 * Personal Brand Plan (`CreatorProfile.brandPlan`).
 *
 * The plan is free-text Markdown written by Nova (see
 * `src/server/agents/brand-plan.md`). The signals we use are the
 * "My vertical and community" section and the "Local brands I'll say yes
 * and no to" section ("Yes:" / "No:" bullets). There is no model call and no
 * network here: we only scan words against a small food-keyword dictionary,
 * so it stays fast and free.
 */

/** Normalized business categories (same food-focused set as `discovery/osm.ts`). */
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  cafe: [
    "cafe",
    "coffee",
    "espresso",
    "latte",
    "matcha",
    "tea",
    "brunch",
    "roastery",
    "bistro",
    "teahouse",
    "cappuccino",
  ],
  dessert: [
    "dessert",
    "bakery",
    "cake",
    "cupcake",
    "donut",
    "doughnut",
    "ice",
    "cream",
    "creamery",
    "gelato",
    "pastry",
    "sweet",
    "confectionery",
    "chocolate",
    "waffle",
    "crepe",
    "boba",
    "pie",
    "cookie",
    "treat",
    "frozen",
  ],
  food: [
    "food",
    "eats",
    "eat",
    "restaurant",
    "dinner",
    "lunch",
    "dining",
    "takeout",
    "burger",
    "pizza",
    "pizzeria",
    "ramen",
    "sushi",
    "pho",
    "taco",
    "taqueria",
    "burrito",
    "thai",
    "italian",
    "mexican",
    "vegan",
    "vegetarian",
    "noodle",
    "sandwich",
    "wrap",
    "chicken",
    "bbq",
    "steak",
    "steakhouse",
    "seafood",
    "dumpling",
    "indian",
    "korean",
    "japanese",
    "chinese",
    "vietnamese",
    "greek",
    "mediterranean",
    "breakfast",
    "curry",
    "kebab",
    "falafel",
    "shawarma",
    "wings",
    "ribs",
    "pub",
    "grill",
    "grille",
    "cantina",
    "kitchen",
    "deli",
    "market",
  ],
};

/**
 * Only specific categories match by category. Mapping every food word to the
 * broad `food` bucket would make almost every restaurant match from a stray
 * "local food" phrase, so food signals only count via a business-name match.
 * (Used for both the "Yes:" and "No:" sides.) `food` is still keepable as a
 * name token like "taco"/"pizza".
 */
const PLAN_CATEGORIES = new Set(["cafe", "dessert"]);

/** Generic food words that must not cause category or name matching. */
const GENERIC_WORDS = new Set([
  "food",
  "foods",
  "eats",
  "eat",
  "restaurant",
  "restaurants",
  "dinner",
  "lunch",
  "dining",
  "takeout",
  "place",
  "places",
  "spot",
  "spots",
  "local",
  "out",
]);

/** Singular/plural forms so "things I'll say yes to" matches real plans. */
function wordForms(word: string): string[] {
  const forms = new Set([word]);
  if (word.endsWith("y")) forms.add(`${word.slice(0, -1)}ies`);
  else if (word.endsWith("s")) forms.add(word.slice(0, -1));
  else forms.add(`${word}s`);
  return [...forms];
}

/** Lowercased word → the business categories it implies. */
const WORD_CATEGORIES = new Map<string, Set<string>>();
for (const [category, words] of Object.entries(CATEGORY_KEYWORDS)) {
  for (const word of words) {
    for (const form of wordForms(word)) {
      const set = WORD_CATEGORIES.get(form) ?? new Set<string>();
      set.add(category);
      WORD_CATEGORIES.set(form, set);
    }
  }
}

export type PlanKeywords = {
  /** Specific categories (`cafe`/`dessert`) the plan's "Yes:" / vertical text points at. */
  categories: Set<string>;
  /** Food words mentioned in the plan (used for name matching). */
  words: Set<string>;
  /** Specific categories (`cafe`/`dessert`) the plan's "No:" text points at. */
  excludeCategories: Set<string>;
  /** Words the plan's "No:" text mentions (used for name exclusion). */
  excludeWords: Set<string>;
};

export type PlanMatch = { fit: boolean; excluded: boolean };

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function collect(text: string): { categories: Set<string>; words: Set<string> } {
  const categories = new Set<string>();
  const words = new Set<string>();
  for (const token of tokenize(text)) {
    const cats = WORD_CATEGORIES.get(token);
    if (!cats) continue;
    if (!GENERIC_WORDS.has(token)) words.add(token);
    for (const category of cats) {
      if (PLAN_CATEGORIES.has(category)) categories.add(category);
    }
  }
  return { categories, words };
}

/**
 * Pull the plan's positive ("vertical" + "Yes:") and negative ("No:")
 * signals out of the Markdown. Robust to extra/missing sections.
 */
function splitPlan(brandPlan: string): { yes: string; no: string } {
  const yes: string[] = [];
  const no: string[] = [];
  const vertical: string[] = [];
  let inVertical = false;

  for (const raw of brandPlan.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^\*\*[^*]*vertical[^*]*\*\*$/i.test(line)) {
      inVertical = true;
      continue;
    }
    if (/^\*\*[^*]+\*\*$/.test(line)) inVertical = false;
    if (inVertical) vertical.push(line);

    const cleaned = line.replace(/^[-*]\s*/, "").trim();
    const yesMatch = /^yes\s*:\s*(.*)$/i.exec(cleaned);
    if (yesMatch) {
      yes.push(yesMatch[1]);
      continue;
    }
    const noMatch = /^no\s*:\s*(.*)$/i.exec(cleaned);
    if (noMatch) no.push(noMatch[1]);
  }

  return { yes: [...yes, ...vertical].join(" "), no: no.join(" ") };
}

const EMPTY_PLAN: PlanKeywords = {
  categories: new Set(),
  words: new Set(),
  excludeCategories: new Set(),
  excludeWords: new Set(),
};

/** Extract the plan's keyword signals once per recommendation query. */
export function extractPlanKeywords(brandPlan: string | null | undefined): PlanKeywords {
  if (!brandPlan) return EMPTY_PLAN;
  const { yes, no } = splitPlan(brandPlan);
  const positive = collect(yes);
  const negative = collect(no);
  return {
    categories: positive.categories,
    words: positive.words,
    excludeCategories: negative.categories,
    excludeWords: negative.words,
  };
}

/** Does a business match the plan (and/or fall under a "No:" rule)? */
export function matchesPlan(
  business: { name: string; category: string | null },
  plan: PlanKeywords,
): PlanMatch {
  if (
    !plan.words.size &&
    !plan.excludeWords.size &&
    !plan.categories.size &&
    !plan.excludeCategories.size
  ) {
    return { fit: false, excluded: false };
  }

  const tokens = new Set(tokenize(business.name));
  const compactName = business.name.toLowerCase().replace(/[^a-z0-9]/g, "");

  const nameHas = (words: Set<string>) => {
    for (const word of words) {
      if (tokens.has(word)) return true;
      if (word.length >= 4 && compactName.includes(word)) return true;
    }
    return false;
  };

  const fit =
    (business.category !== null && plan.categories.has(business.category)) ||
    nameHas(plan.words);
  const excluded =
    (business.category !== null && plan.excludeCategories.has(business.category)) ||
    nameHas(plan.excludeWords);

  return { fit, excluded };
}
