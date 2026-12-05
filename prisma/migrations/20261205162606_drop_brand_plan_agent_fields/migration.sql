/*
  Warnings:

  - You are about to drop the column `brandPlanAgentInstructions` on the `CreatorProfile` table. All the data in the column will be lost.
  - You are about to drop the column `brandPlanAgentName` on the `CreatorProfile` table. All the data in the column will be lost.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CreatorProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "name" TEXT,
    "handleIg" TEXT,
    "handleTiktok" TEXT,
    "bio" TEXT,
    "niche" TEXT NOT NULL DEFAULT '[]',
    "city" TEXT,
    "lat" REAL,
    "lng" REAL,
    "followerCount" INTEGER,
    "avgViews" INTEGER,
    "introAudioUrl" TEXT,
    "brandPlan" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "CreatorProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CreatorProfile" ("avgViews", "bio", "brandPlan", "city", "createdAt", "followerCount", "handleIg", "handleTiktok", "id", "introAudioUrl", "lat", "lng", "name", "niche", "updatedAt", "userId") SELECT "avgViews", "bio", "brandPlan", "city", "createdAt", "followerCount", "handleIg", "handleTiktok", "id", "introAudioUrl", "lat", "lng", "name", "niche", "updatedAt", "userId" FROM "CreatorProfile";
DROP TABLE "CreatorProfile";
ALTER TABLE "new_CreatorProfile" RENAME TO "CreatorProfile";
CREATE UNIQUE INDEX "CreatorProfile_userId_key" ON "CreatorProfile"("userId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
