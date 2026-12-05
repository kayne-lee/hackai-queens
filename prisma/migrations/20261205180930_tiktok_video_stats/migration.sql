-- AlterTable
ALTER TABLE "CreatorProfile" ADD COLUMN "followingCount" INTEGER;
ALTER TABLE "CreatorProfile" ADD COLUMN "statsUpdatedAt" DATETIME;
ALTER TABLE "CreatorProfile" ADD COLUMN "totalLikes" INTEGER;
ALTER TABLE "CreatorProfile" ADD COLUMN "totalVideos" INTEGER;

-- AlterTable
ALTER TABLE "PortfolioItem" ADD COLUMN "likes" INTEGER;
ALTER TABLE "PortfolioItem" ADD COLUMN "postedAt" DATETIME;
ALTER TABLE "PortfolioItem" ADD COLUMN "shares" INTEGER;
ALTER TABLE "PortfolioItem" ADD COLUMN "views" INTEGER;
