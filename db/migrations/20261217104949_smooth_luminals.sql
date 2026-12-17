CREATE TABLE `device_tokens` (
	`token` text PRIMARY KEY NOT NULL,
	`environment` text NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
