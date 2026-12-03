-- Align with the shared annotated document and frontend PR40. Values are retained.
ALTER TABLE "forms" RENAME COLUMN "mostAffectingCondition" TO "mostImpactfulConditionDescription";
--> statement-breakpoint
ALTER TABLE "forms" RENAME COLUMN "healthMaintenanceActivities" TO "healthyLivingPractices";
--> statement-breakpoint
ALTER TABLE "forms" RENAME COLUMN "healthierEatingChanges" TO "healthierEatingChangesNeeded";
--> statement-breakpoint
ALTER TABLE "forms" RENAME COLUMN "previousVisitLearnings" TO "previousVisitLearningRecall";
--> statement-breakpoint
ALTER TABLE "forms" RENAME COLUMN "previousVisitApplications" TO "previousVisitLearningApplication";
--> statement-breakpoint
ALTER TABLE "forms" RENAME COLUMN "previousVisitBarriers" TO "previousVisitLearningBarriers";
--> statement-breakpoint
ALTER TABLE "forms" RENAME COLUMN "healthSupportPreferences" TO "futureHealthSupportRequested";
