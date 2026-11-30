import { describe, expect, it } from 'vitest';
import { InMemoryCancellationStore } from '../cancellations/cancellation-store.js';
import { CancellationsService } from '../cancellations/cancellations.service.js';
import { KnowledgeService } from '../knowledge/knowledge.service.js';
import { InMemoryOrdersApi } from '../orders/orders-api.js';
import { OrdersService } from '../orders/orders.service.js';
import { SYSTEM_PROMPT } from './system-prompt.js';
import { createGetOrderTool } from './tools/get-order.tool.js';
import { createRequestCancellationTool } from './tools/request-cancellation.tool.js';
import { createSearchKnowledgeTool } from './tools/search-knowledge.tool.js';

describe('SYSTEM_PROMPT', () => {
  it('refers to every tool by its real name, so renaming a tool cannot silently break the prompt', () => {
    const orders = new OrdersService(new InMemoryOrdersApi([]));
    const cancellations = new CancellationsService(orders, new InMemoryCancellationStore());
    const context = { customerId: 'customer-001', sessionId: 's1', turnId: 't1' };
    const names = [
      createGetOrderTool(orders, cancellations, context.customerId).name,
      createSearchKnowledgeTool(new KnowledgeService([])).name,
      createRequestCancellationTool(cancellations, context, '').name,
    ];

    for (const name of names) {
      expect(SYSTEM_PROMPT).toContain(name);
    }
  });
});
