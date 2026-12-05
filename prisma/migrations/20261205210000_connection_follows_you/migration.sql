-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Connection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "creatorId" TEXT NOT NULL,
    "otherHandle" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "displayName" TEXT,
    "isMutual" BOOLEAN NOT NULL DEFAULT false,
    "followsYou" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Connection_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Connection" ("createdAt", "creatorId", "displayName", "id", "isMutual", "otherHandle", "platform") SELECT "createdAt", "creatorId", "displayName", "id", "isMutual", "otherHandle", "platform" FROM "Connection";
DROP TABLE "Connection";
ALTER TABLE "new_Connection" RENAME TO "Connection";
CREATE INDEX "Connection_creatorId_idx" ON "Connection"("creatorId");
CREATE UNIQUE INDEX "Connection_creatorId_platform_otherHandle_key" ON "Connection"("creatorId", "platform", "otherHandle");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
