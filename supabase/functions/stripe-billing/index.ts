import { handleBilling } from '../_shared/handlers.ts';

Deno.serve((req: Request) => handleBilling(req, (name) => Deno.env.get(name)));
