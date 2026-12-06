-- CreateEnum
CREATE TYPE "Role" AS ENUM ('EMPLOYEE', 'HR', 'EXEC', 'ADMIN');

-- CreateEnum
CREATE TYPE "ItemSetStatus" AS ENUM ('DRAFT', 'ACTIVE', 'RETIRED');

-- CreateEnum
CREATE TYPE "LatterType" AS ENUM ('COMMENT', 'MULTI_RATER');

-- CreateEnum
CREATE TYPE "Half" AS ENUM ('FIRST', 'SECOND');

-- CreateEnum
CREATE TYPE "EvalStatus" AS ENUM ('NOT_STARTED', 'GOAL_SET', 'SELF_DONE', 'FIRST_DONE', 'SECOND_DONE', 'FINALIZED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "roles" "Role"[] DEFAULT ARRAY['EMPLOYEE']::"Role"[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "employeeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JobType" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "JobType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaySystem" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "payUnit" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "PaySystem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Grade" (
    "id" TEXT NOT NULL,
    "paySystemId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "yenPerStep" INTEGER,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Grade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Employee" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "anonId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "birthDate" TEXT NOT NULL,
    "hireDate" DATE NOT NULL,
    "rehireDate" DATE,
    "retireDate" DATE,
    "onLeave" BOOLEAN NOT NULL DEFAULT false,
    "departmentId" TEXT NOT NULL,
    "jobTypeId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "paySystemId" TEXT NOT NULL,
    "currentStep" INTEGER,
    "firstEvaluatorId" TEXT,
    "secondEvaluatorId" TEXT,
    "finalEvaluatorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dependent" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "relation" TEXT NOT NULL,
    "birthDate" TEXT NOT NULL,
    "cohabiting" BOOLEAN NOT NULL DEFAULT true,
    "incomeOk" BOOLEAN NOT NULL DEFAULT true,
    "healthInsDependent" BOOLEAN NOT NULL DEFAULT false,
    "familyAllowance" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,

    CONSTRAINT "Dependent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Salary" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "amount" TEXT NOT NULL,
    "step" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Salary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemSet" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "paySystemId" TEXT,
    "effectiveFrom" DATE NOT NULL,
    "status" "ItemSetStatus" NOT NULL DEFAULT 'DRAFT',
    "compItemCount" INTEGER NOT NULL DEFAULT 8,
    "perItemMax" INTEGER NOT NULL DEFAULT 10,
    "compMax" INTEGER NOT NULL DEFAULT 80,
    "latterType" "LatterType" NOT NULL DEFAULT 'MULTI_RATER',
    "latterMax" INTEGER NOT NULL DEFAULT 20,
    "latterLabels" TEXT[],
    "parentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemCategory" (
    "id" TEXT NOT NULL,
    "itemSetId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ItemCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Item" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "no" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RankRule" (
    "id" TEXT NOT NULL,
    "minScore" DOUBLE PRECISION NOT NULL,
    "maxScore" DOUBLE PRECISION,
    "rank" TEXT NOT NULL,
    "stepChange" INTEGER NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RankRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Period" (
    "id" TEXT NOT NULL,
    "fiscalYear" INTEGER NOT NULL,
    "half" "Half" NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "reviewStart" DATE,
    "reviewEnd" DATE,
    "itemSetId" TEXT,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Period_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PeriodRater" (
    "periodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,

    CONSTRAINT "PeriodRater_pkey" PRIMARY KEY ("periodId","employeeId")
);

-- CreateTable
CREATE TABLE "Evaluation" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "itemSetId" TEXT NOT NULL,
    "status" "EvalStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "header" JSONB NOT NULL,
    "firstEvaluatorId" TEXT,
    "secondEvaluatorId" TEXT,
    "finalEvaluatorId" TEXT,
    "latterSelf" INTEGER,
    "latterFirst" INTEGER,
    "latterSecond" INTEGER,
    "latterFinal" INTEGER,
    "firstReview" TEXT,
    "secondReview" TEXT,
    "finalReview" TEXT,
    "totalScore" DOUBLE PRECISION,
    "autoRank" TEXT,
    "finalRank" TEXT,
    "finalizedByUserId" TEXT,
    "finalizedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Evaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvaluationItem" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "itemId" TEXT,
    "categoryName" TEXT,
    "itemName" TEXT,
    "itemDetail" TEXT,
    "goal" TEXT,
    "midPoint" TEXT,
    "midSelfComment" TEXT,
    "selfText" TEXT,
    "firstText" TEXT,
    "actionForGoal" TEXT,
    "scoreSelf" INTEGER,
    "scoreFirst" INTEGER,
    "scoreSecond" INTEGER,
    "scoreFinal" INTEGER,

    CONSTRAINT "EvaluationItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LatterItem" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "text" TEXT,
    "firstComment" TEXT,
    "secondComment" TEXT,
    "finalComment" TEXT,

    CONSTRAINT "LatterItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MultiRaterScore" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "raterId" TEXT NOT NULL,
    "latterOrder" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,

    CONSTRAINT "MultiRaterScore_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayDecision" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "oldSalary" TEXT NOT NULL,
    "suggestedStepChange" INTEGER,
    "decidedStepChange" INTEGER,
    "raiseAmount" TEXT,
    "newSalary" TEXT,
    "reason" TEXT,
    "decidedByUserId" TEXT,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "PayDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StatusEvent" (
    "id" TEXT NOT NULL,
    "evaluationId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "fromStatus" "EvalStatus" NOT NULL,
    "toStatus" "EvalStatus" NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "comment" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StatusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Consent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "agreed" BOOLEAN NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "Consent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorUserId" TEXT,
    "actorName" TEXT,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "action" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_employeeId_key" ON "User"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "Department_name_key" ON "Department"("name");

-- CreateIndex
CREATE UNIQUE INDEX "JobType_name_key" ON "JobType"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PaySystem_code_key" ON "PaySystem"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Grade_paySystemId_code_key" ON "Grade"("paySystemId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_code_key" ON "Employee"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_anonId_key" ON "Employee"("anonId");

-- CreateIndex
CREATE UNIQUE INDEX "Period_fiscalYear_half_key" ON "Period"("fiscalYear", "half");

-- CreateIndex
CREATE UNIQUE INDEX "Evaluation_periodId_employeeId_key" ON "Evaluation"("periodId", "employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "EvaluationItem_evaluationId_order_key" ON "EvaluationItem"("evaluationId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "LatterItem_evaluationId_order_key" ON "LatterItem"("evaluationId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "MultiRaterScore_evaluationId_raterId_latterOrder_key" ON "MultiRaterScore"("evaluationId", "raterId", "latterOrder");

-- CreateIndex
CREATE UNIQUE INDEX "PayDecision_evaluationId_key" ON "PayDecision"("evaluationId");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Grade" ADD CONSTRAINT "Grade_paySystemId_fkey" FOREIGN KEY ("paySystemId") REFERENCES "PaySystem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_jobTypeId_fkey" FOREIGN KEY ("jobTypeId") REFERENCES "JobType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_paySystemId_fkey" FOREIGN KEY ("paySystemId") REFERENCES "PaySystem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_firstEvaluatorId_fkey" FOREIGN KEY ("firstEvaluatorId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_secondEvaluatorId_fkey" FOREIGN KEY ("secondEvaluatorId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_finalEvaluatorId_fkey" FOREIGN KEY ("finalEvaluatorId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dependent" ADD CONSTRAINT "Dependent_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Salary" ADD CONSTRAINT "Salary_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemSet" ADD CONSTRAINT "ItemSet_paySystemId_fkey" FOREIGN KEY ("paySystemId") REFERENCES "PaySystem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemCategory" ADD CONSTRAINT "ItemCategory_itemSetId_fkey" FOREIGN KEY ("itemSetId") REFERENCES "ItemSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Item" ADD CONSTRAINT "Item_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "ItemCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeriodRater" ADD CONSTRAINT "PeriodRater_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "Period"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PeriodRater" ADD CONSTRAINT "PeriodRater_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "Period"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Evaluation" ADD CONSTRAINT "Evaluation_itemSetId_fkey" FOREIGN KEY ("itemSetId") REFERENCES "ItemSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvaluationItem" ADD CONSTRAINT "EvaluationItem_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LatterItem" ADD CONSTRAINT "LatterItem_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MultiRaterScore" ADD CONSTRAINT "MultiRaterScore_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MultiRaterScore" ADD CONSTRAINT "MultiRaterScore_raterId_fkey" FOREIGN KEY ("raterId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayDecision" ADD CONSTRAINT "PayDecision_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StatusEvent" ADD CONSTRAINT "StatusEvent_evaluationId_fkey" FOREIGN KEY ("evaluationId") REFERENCES "Evaluation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Consent" ADD CONSTRAINT "Consent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
