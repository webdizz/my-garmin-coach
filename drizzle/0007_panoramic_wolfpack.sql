CREATE TABLE `weather_day` (
	`date` text(10) PRIMARY KEY NOT NULL,
	`tempMinC` real NOT NULL,
	`tempMaxC` real NOT NULL,
	`precipMm` real NOT NULL,
	`precipProbPct` real NOT NULL,
	`windMaxKph` real NOT NULL,
	`fetchedAt` integer NOT NULL
);
