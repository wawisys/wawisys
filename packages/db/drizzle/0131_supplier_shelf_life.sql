ALTER TABLE "supplier_items" DROP CONSTRAINT "supplier_items_values";--> statement-breakpoint
ALTER TABLE "supplier_items" ADD COLUMN "shelf_life_days" integer;--> statement-breakpoint
ALTER TABLE "supplier_items" ADD CONSTRAINT "supplier_items_values" CHECK (("supplier_items"."purchase_price" is null or "supplier_items"."purchase_price" >= 0) and "supplier_items"."min_quantity" between 1 and 100000
        and ("supplier_items"."shelf_life_days" is null or "supplier_items"."shelf_life_days" between 1 and 3650));