import { createInsertSchema } from "drizzle-zod";
import { address } from "~/server/db/schema";

export const insertAddressSchema = createInsertSchema(address);
