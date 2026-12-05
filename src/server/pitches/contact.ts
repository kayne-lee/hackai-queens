import { cached, DAY } from "~/server/cache";
import { getCity } from "~/server/discovery/cities";
import { distinctiveTokens } from "~/server/discovery/ugc";
import {
  googleSearch,
  scrapeCreatorsKey,
  tiktokProfileBio,
} from "~/server/discovery/scrapecreators";

/**
 * Find how to reach a local business for a cold pitch: contact emails, then
 * phone numbers, then (always) a Google Maps search as the last resort. Email sources,
 * best first: the business website (home page, then the contact/about pages
 * it links to), the TikTok bio, then Google results. Everything is cached,
 * and any source failing just yields fewer candidates; this never throws.
 *
 * Instagram's `business_email` was tested (2026-12-05) and is always null for
 * logged-out scrapers, so it isn't a source.
 */

export type ContactSource = "website" | "tiktok" | "google";
export type ContactEmail = { email: string; source: ContactSource };
export type ContactPhone = { phone: string; source: "osm" | "website" | "google" };
export type BusinessContact = {
  emails: ContactEmail[];
  phones: ContactPhone[];
  /** Always set: a Google Maps search for the business, the last resort
   *  (Maps lists a phone or messaging for nearly every food spot). */
  mapsUrl: string;
  checkedAt: string;
};

type ContactInput = {
  id: string;
  name: string;
  cityKey: string;
  address: string | null;
  websiteUrl: string | null;
  tiktokHandle: string | null;
  phone: string | null;
};

// North American numbers, e.g. (613) 555-0134, 613.555.0134, +1 613 555 0134.
const PHONE_RE = /(?:\+?1[\s.-]?)?\(?\b([2-9]\d{2})\)?[\s.-]?([2-9]\d{2})[\s.-]?(\d{4})\b/g;
const TEL_RE = /href=["']tel:([^"']{7,30})["']/gi;

/** Digits-only key (last 10) so "+1 (613) 555-0134" and "613-555-0134" dedupe. */
function phoneKey(phone: string): string {
  return phone.replace(/\D/g, "").slice(-10);
}

/** "(613) 555-0134" for 10-digit NA numbers; anything else as written. */
export function formatPhone(phone: string): string {
  const digits = phoneKey(phone);
  if (digits.length !== 10) return phone.trim();
  return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
}

function phonesInText(text: string): string[] {
  return [...text.matchAll(PHONE_RE)].map((m) => `${m[1]}${m[2]}${m[3]}`);
}

function telLinks(html: string): string[] {
  return [...html.matchAll(TEL_RE)]
    .map((m) => decodeURIComponent(m[1] ?? ""))
    .filter((phone) => phoneKey(phone).length >= 10);
}

export function mapsSearchUrl(name: string, address: string | null, cityName: string): string {
  const query = [name, address, cityName].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,24}/gi;
// Asset filenames, tracking pixels and site-builder addresses look like emails.
// Wix sites also embed Sentry DSNs like <hex>@sentry-next.wixpress.com.
const JUNK_RE =
  /\.(png|jpe?g|gif|webp|svg|css|js)$|@([a-z0-9-]+\.)*(sentry[a-z0-9-]*|wixpress|example|domain|email|yoursite|godaddy|squarespace)\.|^(no-?reply|donotreply)@|^[0-9a-f]{24,}@/i;
const PREFERRED = ["hello", "hi", "info", "contact", "marketing", "events", "team", "social"];
/** Links worth following from the home page (by href or link text). */
const CONTACT_LINK_RE = /contact|about|reach|get-?in-?touch|enquir|inquir|catering|events|connect/i;
const CONTACT_PAGE_RE = /contact|get-?in-?touch|enquir|inquir/i;
const FALLBACK_PATHS = ["/contact", "/contact-us"];
const MAX_SUBPAGES = 4;

function isRealEmail(email: string): boolean {
  return !JUNK_RE.test(email);
}

/** Cloudflare "email protection" hides addresses as hex XOR'd with a key. */
function decodeCfEmails(html: string): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(/data-cfemail="([0-9a-f]+)"|\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/gi)) {
    const hex = match[1] ?? match[2];
    if (!hex || hex.length < 4) continue;
    const key = parseInt(hex.slice(0, 2), 16);
    let email = "";
    for (let i = 2; i < hex.length; i += 2) email += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
    out.push(email);
  }
  return out;
}

function emailsIn(text: string): string[] {
  const decoded = `${text.replace(/&#64;|%40|\[at\]|\(at\)/gi, "@")} ${decodeCfEmails(text).join(" ")}`;
  const found = new Set<string>();
  for (const match of decoded.matchAll(EMAIL_RE)) {
    const email = match[0].toLowerCase().replace(/^mailto:/, "");
    if (isRealEmail(email)) found.add(email);
  }
  return [...found];
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

type Page = { url: string; html: string };

export async function fetchPage(url: string): Promise<Page | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
        accept: "text/html,application/xhtml+xml",
      },
      redirect: "follow",
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return { url: response.url || url, html: (await response.text()).slice(0, 600_000) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Same-site links from the home page that look like contact/about pages. */
function contactLinks(home: Page): string[] {
  const host = hostOf(home.url);
  const links = new Map<string, number>();
  for (const match of home.html.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    const href = match[1] ?? "";
    const text = (match[2] ?? "").replace(/<[^>]+>/g, " ");
    if (!CONTACT_LINK_RE.test(href) && !CONTACT_LINK_RE.test(text)) continue;
    let url: URL;
    try {
      url = new URL(href, home.url);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(url.protocol) || hostOf(url.href) !== host) continue;
    url.hash = "";
    // Contact pages first, then about/events/catering.
    const rank = CONTACT_PAGE_RE.test(url.pathname) || CONTACT_PAGE_RE.test(text) ? 0 : 1;
    const key = url.href.replace(/\/$/, "");
    if (key !== home.url.replace(/\/$/, "")) links.set(key, Math.min(links.get(key) ?? 9, rank));
  }
  return [...links.entries()].sort((a, b) => a[1] - b[1]).map(([url]) => url);
}

type SiteScan = { emails: string[]; phones: string[] };

export async function scanWebsite(websiteUrl: string): Promise<SiteScan> {
  return cached(`site-contact:v3:${websiteUrl}`, 7 * DAY, async () => {
    const home = await fetchPage(websiteUrl);
    if (!home) return { emails: [], phones: [] };
    const emails = new Set(emailsIn(home.html));
    const phones = new Set(telLinks(home.html));
    // The home page usually has the email; only dig deeper when it doesn't.
    if (emails.size > 0) return { emails: [...emails], phones: [...phones] };

    const origin = new URL(home.url).origin;
    const candidates = [...contactLinks(home), ...FALLBACK_PATHS.map((p) => `${origin}${p}`)];
    const visited = new Set<string>();
    for (const url of candidates) {
      if (visited.size >= MAX_SUBPAGES) break;
      if (visited.has(url)) continue;
      visited.add(url);
      const page = await fetchPage(url);
      if (!page) continue;
      for (const email of emailsIn(page.html)) emails.add(email);
      for (const phone of telLinks(page.html)) phones.add(phone);
      if (emails.size > 0) break;
    }
    return { emails: [...emails], phones: [...phones] };
  });
}

async function tiktokEmails(handle: string): Promise<string[]> {
  try {
    const profile = await tiktokProfileBio(handle);
    return profile ? emailsIn(`${profile.bio} ${profile.link ?? ""}`) : [];
  } catch {
    return [];
  }
}

const compact = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Does this text mention the business by a distinctive word of its name? */
function mentionsName(text: string, name: string): boolean {
  // Short words ("tea", "bar") match too much; prefer 4+ letters when present.
  const all = distinctiveTokens(name);
  const long = all.filter((token) => token.length >= 4);
  const tokens = long.length > 0 ? long : all;
  const haystack = compact(text);
  return tokens.length > 0 ? tokens.some((t) => haystack.includes(t)) : haystack.includes(compact(name));
}

/**
 * Google snippets mention plenty of other businesses' addresses (directories,
 * recruiters, the city), so an email only counts when its domain is the
 * business's website or the address itself contains a distinctive name word
 * (info@atomica.ca, lavenuebakery@gmail.com). Tested 2026-12-05: about half
 * of raw snippet emails belonged to someone else.
 */
function emailBelongsTo(email: string, name: string, websiteHost: string | null): boolean {
  const [local = "", domain = ""] = email.split("@");
  if (websiteHost && domain.endsWith(websiteHost)) return true;
  const domainName = domain.split(".").slice(0, -1).join("");
  return mentionsName(`${local} ${domainName}`, name) && !/gov|city|recruit|realty|century21/.test(domain);
}

async function googleContacts(
  name: string,
  cityName: string,
  websiteHost: string | null,
): Promise<{ emails: string[]; phones: string[] }> {
  try {
    const results = await googleSearch(`"${name}" ${cityName} email contact`);
    // Phones only from results that are about this business.
    const about = results.filter((r) => mentionsName(`${r.title ?? ""} ${r.url}`, name));
    const text = results.map((r) => `${r.title ?? ""} ${r.description ?? ""}`).join(" ");
    return {
      emails: emailsIn(text).filter((email) => emailBelongsTo(email, name, websiteHost)),
      phones: phonesInText(about.map((r) => `${r.title ?? ""} ${r.description ?? ""}`).join(" ")),
    };
  } catch {
    return { emails: [], phones: [] };
  }
}

/** Rank: business-domain addresses first, then friendly inboxes, then the rest. */
function rank(emails: ContactEmail[], host: string | null): ContactEmail[] {
  const score = ({ email, source }: ContactEmail) => {
    const [local = "", domain = ""] = email.split("@");
    return (
      (host && domain.endsWith(host) ? 4 : 0) +
      (PREFERRED.includes(local) ? 2 : 0) +
      (source === "website" ? 1 : 0)
    );
  };
  return [...emails].sort((a, b) => score(b) - score(a));
}

export async function findBusinessContact(business: ContactInput): Promise<BusinessContact> {
  return cached(`pitch-contact:v7:${business.id}`, 14 * DAY, async () => {
    const seen = new Map<string, ContactEmail>();
    const add = (emails: string[], source: ContactSource) => {
      for (const email of emails) {
        if (isRealEmail(email) && !seen.has(email)) seen.set(email, { email, source });
      }
    };

    const phones = new Map<string, ContactPhone>();
    const addPhones = (list: string[], source: ContactPhone["source"]) => {
      for (const phone of list) {
        const key = phoneKey(phone);
        if (key.length >= 10 && !phones.has(key)) phones.set(key, { phone: formatPhone(phone), source });
      }
    };
    if (business.phone) addPhones([business.phone], "osm");

    const city = getCity(business.cityKey);
    const site = business.websiteUrl
      ? await scanWebsite(business.websiteUrl)
      : { emails: [], phones: [] };
    add(site.emails, "website");
    addPhones(site.phones, "website");
    // The paid sources only run when the free one found no email.
    if (seen.size === 0 && scrapeCreatorsKey()) {
      if (business.tiktokHandle) add(await tiktokEmails(business.tiktokHandle), "tiktok");
      if (seen.size === 0) {
        const google = await googleContacts(business.name, city?.name ?? "", hostOf(business.websiteUrl));
        add(google.emails, "google");
        addPhones(google.phones, "google");
      }
    }

    return {
      emails: rank([...seen.values()], hostOf(business.websiteUrl)).slice(0, 5),
      phones: [...phones.values()].slice(0, 3),
      mapsUrl: mapsSearchUrl(business.name, business.address, city ? `${city.name}, ${city.region}` : ""),
      checkedAt: new Date().toISOString(),
    };
  });
}
