-- DropForeignKey
ALTER TABLE "Employee" DROP CONSTRAINT "Employee_gradeId_fkey";

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "salaryGradeId" TEXT,
ALTER COLUMN "gradeId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "SalaryTable" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "status" "ItemSetStatus" NOT NULL DEFAULT 'ACTIVE',
    "note" TEXT,
    "sourceSheet" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalaryTable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalaryGrade" (
    "id" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "payUnit" TEXT NOT NULL,
    "steps" INTEGER[],

    CONSTRAINT "SalaryGrade_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalaryGrade_tableId_order_key" ON "SalaryGrade"("tableId", "order");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_salaryGradeId_fkey" FOREIGN KEY ("salaryGradeId") REFERENCES "SalaryGrade"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalaryGrade" ADD CONSTRAINT "SalaryGrade_tableId_fkey" FOREIGN KEY ("tableId") REFERENCES "SalaryTable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
