-- CreateTable
CREATE TABLE "Pitch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "creatorId" TEXT NOT NULL,
    "localBusinessId" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "offer" TEXT NOT NULL DEFAULT 'OPEN',
    "channel" TEXT NOT NULL DEFAULT 'EMAIL',
    "contactEmail" TEXT,
    "subject" TEXT,
    "message" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "statusChangedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" DATETIME,
    "postedUrl" TEXT,
    "token" TEXT NOT NULL,
    "linkUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Pitch_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "CreatorProfile" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PitchView" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "pitchId" TEXT NOT NULL,
    "via" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PitchView_pitchId_fkey" FOREIGN KEY ("pitchId") REFERENCES "Pitch" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "Pitch_token_key" ON "Pitch"("token");

-- CreateIndex
CREATE INDEX "Pitch_localBusinessId_idx" ON "Pitch"("localBusinessId");

-- CreateIndex
CREATE UNIQUE INDEX "Pitch_creatorId_localBusinessId_key" ON "Pitch"("creatorId", "localBusinessId");

-- CreateIndex
CREATE INDEX "PitchView_pitchId_idx" ON "PitchView"("pitchId");
