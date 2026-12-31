/**
 * Zod would otherwise build parsers with `new Function`, which the project rules out (AOT) and the
 * web page's security policy blocks. Must be imported before any schema is made.
 */
import { z } from "zod";

z.config({ jitless: true });
