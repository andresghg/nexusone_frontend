import 'server-only'
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { relations } from "./relations";

// Solo servidor. prepare:false es necesario con el pooler en modo transacción (puerto 6543).
//
// Conexiones por instancia de la app (DB_POOL_MAX): en un hosting serverless (Vercel…) cada instancia abre su propio
// pool, y muchas instancias a la vez agotan las conexiones del pooler de Supabase. Con el pooler por delante basta un
// pool chico (3-5); en local o en un servidor propio y fijo, el valor por defecto (10) está bien.
// idle_timeout cierra las conexiones ociosas (la instancia serverless se congela y las deja colgadas).
const max = Number(process.env.DB_POOL_MAX)
const client = postgres(process.env.DATABASE_URL!, {
  prepare: false,
  max: Number.isInteger(max) && max > 0 ? max : 10,
  idle_timeout: 20,
  connect_timeout: 10,
});

export const db = drizzle({ client, relations });
