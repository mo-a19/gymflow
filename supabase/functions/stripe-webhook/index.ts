import { handleWebhook } from '../_shared/handlers.ts';

Deno.serve((req: Request) => handleWebhook(req, (name) => Deno.env.get(name)));
