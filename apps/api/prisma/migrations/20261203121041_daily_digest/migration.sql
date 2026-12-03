-- CreateTable
CREATE TABLE "DailyDigest" (
    "userId" TEXT NOT NULL,
    "digestDate" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyDigest_pkey" PRIMARY KEY ("userId","digestDate")
);

-- CreateIndex
CREATE INDEX "DailyDigest_digestDate_idx" ON "DailyDigest"("digestDate");

-- AddForeignKey
ALTER TABLE "DailyDigest" ADD CONSTRAINT "DailyDigest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
