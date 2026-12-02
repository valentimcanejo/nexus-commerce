import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Response } from 'express';
import { z } from 'zod';
import type { AgentEvent } from '../agent/agent.graph.js';
import { CurrentCustomer } from '../auth/current-customer.decorator.js';
import type { Customer } from '../auth/customers.js';
import type { Citation } from '../knowledge/knowledge.service.js';
import { LlmUnavailableError } from '../llm/llm.errors.js';
import { ChatService } from './chat.service.js';

export const LLM_UNAVAILABLE_MESSAGE =
  'O assistente está temporariamente indisponível. Tente novamente em alguns instantes.';

// No customer id here on purpose: identity comes only from the token, and unknown fields are dropped.
const chatRequestSchema = z.object({
  sessionId: z.string().trim().min(1).max(100),
  message: z.string().trim().min(1).max(2000),
});

interface ChatResponse {
  sessionId: string;
  answer: string;
  citations: Citation[];
}

@Controller('chat')
export class ChatController {
  private readonly logger = new Logger('Chat');

  constructor(private readonly chatService: ChatService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  async chat(@CurrentCustomer() customer: Customer, @Body() body: unknown): Promise<ChatResponse> {
    const { sessionId, message } = parseChatRequest(body);
    try {
      const reply = await this.chatService.reply({ customerId: customer.id, sessionId, message });
      return { sessionId, ...reply };
    } catch (error) {
      if (error instanceof LlmUnavailableError) {
        throw new ServiceUnavailableException(LLM_UNAVAILABLE_MESSAGE);
      }
      throw error;
    }
  }

  // Same request as POST /chat, answered as Server-Sent Events. Validation and auth fail as plain
  // HTTP errors; once the stream is open the status is already 200, so a failure becomes an event.
  @Post('stream')
  async chatStream(
    @CurrentCustomer() customer: Customer,
    @Body() body: unknown,
    @Res() response: Response,
  ): Promise<void> {
    const { sessionId, message } = parseChatRequest(body);
    response.status(HttpStatus.OK).set({
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    });
    response.flushHeaders();
    const send = (event: string, data: unknown) => {
      // The turn keeps running if the client leaves: a tool may already have acted on its behalf.
      if (response.writableEnded || response.destroyed) return;
      response.write(`event: ${event}
data: ${JSON.stringify(data)}

`);
    };

    try {
      const reply = await this.chatService.reply({
        customerId: customer.id,
        sessionId,
        message,
        onEvent: (event) => {
          send(event.type, eventData(event));
        },
      });
      send('done', { sessionId, ...reply });
    } catch (error) {
      send('error', this.streamError(error));
    } finally {
      response.end();
    }
  }

  private streamError(error: unknown) {
    if (error instanceof LlmUnavailableError) {
      return { statusCode: HttpStatus.SERVICE_UNAVAILABLE, message: LLM_UNAVAILABLE_MESSAGE };
    }
    // Nest's exception filter would log this for POST /chat; here the response is already sent.
    this.logger.error('chat stream failed', error instanceof Error ? error.stack : String(error));
    return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
  }
}

function parseChatRequest(body: unknown) {
  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException('Body must have a non-empty sessionId and message');
  }
  return parsed.data;
}

function eventData(event: AgentEvent) {
  return event.type === 'tool' ? { name: event.name } : { text: event.text };
}
