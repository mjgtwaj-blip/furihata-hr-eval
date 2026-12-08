-- CreateEnum
CREATE TYPE "CareerLevel" AS ENUM ('NEWCOMER', 'REGULAR', 'SENIOR');

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "careerLevel" "CareerLevel",
ADD COLUMN     "careerLevelSetAt" TIMESTAMP(3),
ADD COLUMN     "careerLevelSetBy" TEXT;

-- AlterTable
ALTER TABLE "Evaluation" ADD COLUMN     "behaviorChecks" JSONB;
