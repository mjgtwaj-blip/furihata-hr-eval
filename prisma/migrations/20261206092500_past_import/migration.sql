-- AlterTable
ALTER TABLE "Evaluation" ADD COLUMN     "importedFrom" TEXT,
ADD COLUMN     "importedRaterScores" INTEGER[] DEFAULT ARRAY[]::INTEGER[];
