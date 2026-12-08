-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "annualApprovedAt" DATE,
ADD COLUMN     "annualApprovedBy" TEXT,
ADD COLUMN     "nationalQual2" BOOLEAN NOT NULL DEFAULT false;
