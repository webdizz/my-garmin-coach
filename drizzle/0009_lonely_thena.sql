CREATE TABLE `coach_memory` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`fact` text NOT NULL,
	`source` text NOT NULL,
	`pinned` integer DEFAULT false NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updatedAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `coach_message` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`threadId` text(26) NOT NULL,
	`role` text NOT NULL,
	`content` text NOT NULL,
	`tokenCount` integer DEFAULT 0 NOT NULL,
	`toolCalls` text,
	`citedMetrics` text,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	FOREIGN KEY (`threadId`) REFERENCES `coach_thread`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `coach_message_thread_created_idx` ON `coach_message` (`threadId`,`createdAt`);--> statement-breakpoint
CREATE TABLE `coach_thread` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`title` text DEFAULT '' NOT NULL,
	`summary` text,
	`summaryTokens` integer DEFAULT 0 NOT NULL,
	`createdAt` integer DEFAULT (unixepoch() * 1000) NOT NULL,
	`updatedAt` integer DEFAULT (unixepoch() * 1000) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `coach_thread_updated_idx` ON `coach_thread` (`updatedAt`);--> statement-breakpoint
CREATE TABLE `message_attachment` (
	`id` text(26) PRIMARY KEY NOT NULL,
	`messageId` text(26) NOT NULL,
	`kind` text NOT NULL,
	`sourceThreadId` text(26),
	`tokenEstimate` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`messageId`) REFERENCES `coach_message`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sourceThreadId`) REFERENCES `coach_thread`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `message_attachment_message_idx` ON `message_attachment` (`messageId`);
--> statement-breakpoint
CREATE VIRTUAL TABLE `coach_message_fts` USING fts5(`message_id` UNINDEXED, `content`);
