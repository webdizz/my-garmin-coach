CREATE TABLE `activity` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`garminId` text NOT NULL,
	`date` text(10),
	`startTime` text,
	`typeKey` text,
	`durationS` real,
	`distanceM` real,
	`avgHr` integer,
	`maxHr` integer,
	`teAerobic` real,
	`teAnaerobic` real,
	`trainingLoad` real,
	`hrZone1S` real,
	`hrZone2S` real,
	`hrZone3S` real,
	`hrZone4S` real,
	`hrZone5S` real
);
--> statement-breakpoint
CREATE UNIQUE INDEX `activity_garmin_id_uq` ON `activity` (`garminId`);--> statement-breakpoint
CREATE INDEX `activity_date_idx` ON `activity` (`date`);--> statement-breakpoint
CREATE TABLE `daily_metric` (
	`date` text(10) PRIMARY KEY NOT NULL,
	`restingHr` integer,
	`hrvLastNight` real,
	`hrvWeeklyAvg` real,
	`bodyBatteryCharged` integer,
	`bodyBatteryDrained` integer,
	`stressOverall` integer,
	`steps` integer
);
--> statement-breakpoint
CREATE TABLE `fitness_age` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`date` text(10) NOT NULL,
	`chronologicalAge` integer,
	`fitnessAge` real,
	`achievableFitnessAge` real,
	`previousFitnessAge` real
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fitness_age_date_uq` ON `fitness_age` (`date`);--> statement-breakpoint
CREATE TABLE `sleep_night` (
	`date` text(10) PRIMARY KEY NOT NULL,
	`sleepSeconds` integer,
	`napSeconds` integer,
	`deepSeconds` integer,
	`lightSeconds` integer,
	`remSeconds` integer,
	`awakeSeconds` integer,
	`score` integer
);
--> statement-breakpoint
CREATE TABLE `vo2max_reading` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`date` text(10) NOT NULL,
	`vo2Max` real,
	`sport` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `vo2max_reading_date_uq` ON `vo2max_reading` (`date`);