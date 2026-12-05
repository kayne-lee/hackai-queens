-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Pitch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "creatorId" TEXT NOT NULL,
    "localBusinessId" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "offer" TEXT NOT NULL DEFAULT 'OPEN',
    "channel" TEXT NOT NULL DEFAULT 'EMAIL',
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "subject" TEXT,
    "message" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "statusChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" DATETIME,
    "postedUrl" TEXT,
    "token" TEXT NOT NULL,
    "linkUrl" TEXT,
    "portfolioId" TEXT,
    "portfolioStatus" TEXT NOT NULL DEFAULT 'NONE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pitch_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Pitch" ("businessName", "channel", "contactEmail", "contactPhone", "createdAt", "creatorId", "id", "linkUrl", "localBusinessId", "message", "offer", "postedUrl", "sentAt", "status", "statusChangedAt", "subject", "token", "updatedAt") SELECT "businessName", "channel", "contactEmail", "contactPhone", "createdAt", "creatorId", "id", "linkUrl", "localBusinessId", "message", "offer", "postedUrl", "sentAt", "status", "statusChangedAt", "subject", "token", "updatedAt" FROM "Pitch";
DROP TABLE "Pitch";
ALTER TABLE "new_Pitch" RENAME TO "Pitch";
CREATE UNIQUE INDEX "Pitch_token_key" ON "Pitch"("token");
CREATE INDEX "Pitch_localBusinessId_idx" ON "Pitch"("localBusinessId");
CREATE UNIQUE INDEX "Pitch_creatorId_localBusinessId_key" ON "Pitch"("creatorId", "localBusinessId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
