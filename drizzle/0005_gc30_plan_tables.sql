CREATE TABLE `plan_slot` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`weekStart` text(10) NOT NULL,
	`date` text(10) NOT NULL,
	`slotRef` text(26),
	`sport` text NOT NULL,
	`sessionType` text,
	`durationS` integer,
	`intensity` text,
	`status` text DEFAULT 'planned' NOT NULL,
	`activityId` text(26)
);
--> statement-breakpoint
CREATE INDEX `plan_slot_week_idx` ON `plan_slot` (`weekStart`);--> statement-breakpoint
CREATE INDEX `plan_slot_date_idx` ON `plan_slot` (`date`);--> statement-breakpoint
CREATE TABLE `plan_suggestion` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`slotId` text(26) NOT NULL,
	`proposedChange` text NOT NULL,
	`reason` text NOT NULL,
	`metricsUsed` text NOT NULL,
	`state` text DEFAULT 'pending' NOT NULL,
	`previousSnapshot` text,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`decidedAt` integer
);
--> statement-breakpoint
CREATE INDEX `plan_suggestion_slot_state_idx` ON `plan_suggestion` (`slotId`,`state`);--> statement-breakpoint
CREATE TABLE `plan_week` (
	`weekStart` text(10) PRIMARY KEY NOT NULL,
	`goalId` text(26),
	`status` text DEFAULT 'draft' NOT NULL,
	`summary` text,
	`updatedAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `weather_forecast` (
	`slotId` text(26) PRIMARY KEY NOT NULL,
	`fetchedAt` integer NOT NULL,
	`tempC` real,
	`precipMm` real,
	`precipProbPct` integer,
	`ok` integer
);
