-- Creator Circle is creators-only: remove business accounts and the
-- business-side tables (BusinessProfile, BusinessAnswer, Match), the
-- DynamicPortfolio.businessId link and User.role.

-- Business users first. Delete their rows explicitly; SQLite may not
-- enforce ON DELETE CASCADE during migrations.
DELETE FROM "Session" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "role" = 'BUSINESS');
DELETE FROM "Account" WHERE "userId" IN (SELECT "id" FROM "User" WHERE "role" = 'BUSINESS');
DELETE FROM "User" WHERE "role" = 'BUSINESS';

-- DropIndex
DROP INDEX "BusinessAnswer_businessId_idx";

-- DropIndex
DROP INDEX "BusinessProfile_userId_key";

-- DropIndex
DROP INDEX "Match_businessId_creatorId_key";

-- DropIndex
DROP INDEX "Match_creatorId_idx";

-- DropIndex
DROP INDEX "Match_businessId_idx";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "BusinessAnswer";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "BusinessProfile";
PRAGMA foreign_keys=on;

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "Match";
PRAGMA foreign_keys=on;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DynamicPortfolio" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "creatorId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "templateId" TEXT NOT NULL DEFAULT 'classic',
    "title" TEXT,
    "theme" TEXT NOT NULL DEFAULT '{}',
    "sections" TEXT NOT NULL DEFAULT '[]',
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DynamicPortfolio_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DynamicPortfolio" ("createdAt", "creatorId", "id", "published", "sections", "slug", "templateId", "theme", "title", "updatedAt") SELECT "createdAt", "creatorId", "id", "published", "sections", "slug", "templateId", "theme", "title", "updatedAt" FROM "DynamicPortfolio";
DROP TABLE "DynamicPortfolio";
ALTER TABLE "new_DynamicPortfolio" RENAME TO "DynamicPortfolio";
CREATE UNIQUE INDEX "DynamicPortfolio_slug_key" ON "DynamicPortfolio"("slug");
CREATE INDEX "DynamicPortfolio_creatorId_idx" ON "DynamicPortfolio"("creatorId");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name" TEXT,
    "email" TEXT,
    "image" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("createdAt", "email", "id", "image", "name", "passwordHash", "updatedAt", "username") SELECT "createdAt", "email", "id", "image", "name", "passwordHash", "updatedAt", "username" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

