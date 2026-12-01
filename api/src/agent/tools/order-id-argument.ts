import { z } from 'zod';

// Models often send ids that look numeric as JSON numbers; coercing keeps that from being
// rejected before the tool's own validation, which still requires digits only.
export const orderIdArgument = z.coerce.string().describe('Numeric order id, e.g. "12345"');
