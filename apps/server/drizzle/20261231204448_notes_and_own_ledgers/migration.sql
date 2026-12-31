CREATE TABLE `notes` (
	`id` text PRIMARY KEY,
	`company` text NOT NULL,
	`text` text NOT NULL,
	`status` text NOT NULL,
	`suggested_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `own_ledgers` (
	`company` text NOT NULL,
	`tally_id` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notes_company` ON `notes` (`company`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `own_ledgers_key` ON `own_ledgers` (`company`,`tally_id`);