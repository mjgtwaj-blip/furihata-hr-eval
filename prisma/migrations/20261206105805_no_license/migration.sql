-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "noLicense" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "SalaryTable" ADD COLUMN     "noLicenseDeduction" INTEGER;
