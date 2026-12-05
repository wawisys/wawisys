import { protectedResourceMetadata } from "@/lib/oauth";

export const dynamic = "force-dynamic";
export const GET = () => protectedResourceMetadata();
