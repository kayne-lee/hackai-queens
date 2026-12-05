-- CreateTable
CREATE TABLE "LocalBusiness" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "cityKey" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "rawCategory" TEXT,
    "address" TEXT,
    "lat" REAL,
    "lng" REAL,
    "websiteUrl" TEXT,
    "igHandle" TEXT,
    "tiktokHandle" TEXT,
    "igFollowers" INTEGER,
    "source" TEXT NOT NULL DEFAULT 'OSM',
    "sourceId" TEXT,
    "ugcStatus" TEXT NOT NULL DEFAULT 'UNCHECKED',
    "ugcScore" REAL NOT NULL DEFAULT 0,
    "ugcEvidence" TEXT NOT NULL DEFAULT '[]',
    "ugcCreators" TEXT NOT NULL DEFAULT '[]',
    "ugcNote" TEXT,
    "checkedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ScrapeCache" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "LocalBusiness_cityKey_ugcStatus_idx" ON "LocalBusiness"("cityKey", "ugcStatus");

-- CreateIndex
CREATE UNIQUE INDEX "LocalBusiness_cityKey_nameKey_key" ON "LocalBusiness"("cityKey", "nameKey");

-- CreateIndex
CREATE INDEX "ScrapeCache_expiresAt_idx" ON "ScrapeCache"("expiresAt");
