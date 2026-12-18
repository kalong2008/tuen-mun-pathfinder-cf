ALTER TABLE `device_tokens` ADD `topics` text DEFAULT '["devotion","notices","schedule","albums","videos","honors","home"]' NOT NULL;--> statement-breakpoint
CREATE TABLE `app_notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`topic` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`page` text NOT NULL,
	`date` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);--> statement-breakpoint
CREATE INDEX `idx_app_notifications_created` ON `app_notifications` (`created_at`);