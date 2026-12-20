-- void:allow-destructive
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_device_tokens` (
	`token` text PRIMARY KEY NOT NULL,
	`environment` text NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	`topics` text DEFAULT '["devotion","notices","schedule","albums","videos","home"]' NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_device_tokens`("token", "environment", "updated_at", "topics") SELECT "token", "environment", "updated_at", "topics" FROM `device_tokens`;--> statement-breakpoint
DROP TABLE `device_tokens`;--> statement-breakpoint
ALTER TABLE `__new_device_tokens` RENAME TO `device_tokens`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
ALTER TABLE `app_notifications` ADD `item` text DEFAULT '' NOT NULL;