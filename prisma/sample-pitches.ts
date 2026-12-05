/**
 * Demo cold pitches for the Kingston creator (`ygk`), so the "Your pitches"
 * tab shows every stage on a fresh machine: one opened and due a follow-up,
 * one making content, one draft (phone call script) and one done.
 * Called from seed.ts after the city snapshots load (businesses are looked
 * up by name, so a missing one is just skipped). Also runnable on its own:
 *
 *   bun prisma/sample-pitches.ts
 */
import { randomBytes } from "node:crypto";

import { PrismaClient } from "../generated/prisma";

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

type SamplePitch = {
  business: string;
  offer: "GIFTED" | "PAID" | "OPEN";
  channel: "EMAIL" | "PHONE" | "TIKTOK";
  contactEmail?: string;
  contactPhone?: string;
  subject?: string;
  message: string;
  status: string;
  sentDaysAgo?: number;
  statusDaysAgo: number;
  viewsDaysAgo?: number[];
};

const PITCHES: SamplePitch[] = [
  {
    business: "Harper's Burger Bar",
    offer: "GIFTED",
    channel: "EMAIL",
    contactEmail: "info@harpersburgerbar.com",
    subject: "Gifted collab idea for Harper's Burger Bar",
    message:
      "Hi Harper's team,\n\nI'm Ava, a Queen's student who reviews Kingston cafes, brunch spots and local shops on TikTok. Your spot on Princess has been on my list since I saw @natinextdoor post about the BBQ.\n\nI'd love to come in for a meal and film a short video for @avaeatsygk. It would be a gifted trade: food in exchange for content, no script or approval needed.\n\nMy portfolio is here: {link}\n\nWould you be open to that in the next few weeks?\n\nAva\n@avaeatsygk",
    status: "VIEWED",
    sentDaysAgo: 6,
    statusDaysAgo: 2,
    viewsDaysAgo: [4, 2],
  },
  {
    business: "CRAVE Coffee House & Bakery",
    offer: "OPEN",
    channel: "EMAIL",
    contactEmail: "info@cravecoffeehouse.ca",
    subject: "A video for CRAVE?",
    message:
      "Hi CRAVE team,\n\nI'm Ava (@avaeatsygk), I make food and coffee videos around Kingston. I'd love to make a video about your bakery case and lattes, either as a gifted collab or a paid UGC piece you can run as an ad, whichever suits you.\n\nHere's my recent work: {link}\n\nWould you be up for it?\n\nAva",
    status: "AGREED",
    sentDaysAgo: 12,
    statusDaysAgo: 3,
    viewsDaysAgo: [11],
  },
  {
    business: "Pilot House",
    offer: "GIFTED",
    channel: "PHONE",
    contactPhone: "(613) 542-0222",
    message:
      "Hi, is the owner or whoever does your social media around? I'm Ava, I make food videos around Kingston on TikTok, mostly cafes and pub spots downtown. I'd love to come in for fish and chips and film a short video about Pilot House in exchange for the meal, nothing to pay. Could I text you a link to my videos so you can have a look?",
    status: "DRAFT",
    statusDaysAgo: 0,
  },
  {
    business: "Stacked Pancake House",
    offer: "GIFTED",
    channel: "TIKTOK",
    message:
      "Hi Stacked! I'm Ava, a food creator in Kingston. I'd love to make a pancake video for you in exchange for breakfast. Here's my work: {link} Would you be open to it?",
    status: "DONE",
    sentDaysAgo: 30,
    statusDaysAgo: 9,
    viewsDaysAgo: [29],
  },
];

export async function seedSamplePitches(db: PrismaClient) {
  const creator = await db.creatorProfile.findFirst({ where: { user: { username: "ygk" } } });
  if (!creator) {
    console.log("  No ygk creator; skipping sample pitches.");
    return 0;
  }
  await db.pitch.deleteMany({ where: { creatorId: creator.id } });

  let count = 0;
  for (const sample of PITCHES) {
    const business = await db.localBusiness.findFirst({
      where: { cityKey: "kingston-on", name: sample.business },
    });
    if (!business) continue;
    await db.pitch.create({
      data: {
        creatorId: creator.id,
        localBusinessId: business.id,
        businessName: business.name,
        offer: sample.offer,
        channel: sample.channel,
        contactEmail: sample.contactEmail ?? null,
        contactPhone: sample.contactPhone ?? null,
        subject: sample.subject ?? null,
        message: sample.message,
        status: sample.status,
        statusChangedAt: daysAgo(sample.statusDaysAgo),
        sentAt: sample.sentDaysAgo != null ? daysAgo(sample.sentDaysAgo) : null,
        token: randomBytes(9).toString("base64url"),
        createdAt: daysAgo(sample.sentDaysAgo ?? 0),
        views: {
          create: (sample.viewsDaysAgo ?? []).map((days) => ({
            via: sample.channel.toLowerCase(),
            createdAt: daysAgo(days),
          })),
        },
      },
    });
    count += 1;
  }
  return count;
}

// Run directly (not when imported by seed.ts).
if (process.argv[1]?.endsWith("sample-pitches.ts")) {
  const db = new PrismaClient();
  seedSamplePitches(db)
    .then((count) => console.log(`Seeded ${count} sample pitches for ygk.`))
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(() => void db.$disconnect());
}
