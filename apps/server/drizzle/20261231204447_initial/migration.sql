CREATE TABLE `drafts` (
	`id` text PRIMARY KEY,
	`company` text NOT NULL,
	`target` text NOT NULL,
	`operation` text NOT NULL,
	`target_id` text,
	`status` text NOT NULL,
	`revision` integer NOT NULL,
	`origin_client` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`validation_messages` text NOT NULL,
	`tally_result` text,
	`before` text,
	`after` text,
	`alter_id` integer,
	`entry_date` text,
	`tally_key` text,
	`mode` text NOT NULL,
	`approved_by` text
);
--> statement-breakpoint
CREATE TABLE `log` (
	`id` text PRIMARY KEY,
	`at` text NOT NULL,
	`company` text NOT NULL,
	`operation` text NOT NULL,
	`target` text NOT NULL,
	`draft_id` text,
	`origin_client` text NOT NULL,
	`mode` text NOT NULL,
	`approved_by` text,
	`outcome` text NOT NULL,
	`message` text NOT NULL,
	`before` text,
	`after` text
);
--> statement-breakpoint
CREATE TABLE `secrets` (
	`name` text PRIMARY KEY,
	`value` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`hash` text PRIMARY KEY,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY,
	`data` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `drafts_status` ON `drafts` (`status`,`created_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `log_draft` ON `log` (`draft_id`);--> statement-breakpoint
CREATE INDEX `log_at` ON `log` (`at`);