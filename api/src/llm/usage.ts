import type { BaseMessage, UsageMetadata } from '@langchain/core/messages';

// LangChain's message types infer `never` for usage_metadata with the default message structure,
// although providers like OpenAI fill it at runtime.
export function usageOf(message: BaseMessage): UsageMetadata | undefined {
  return (message as { usage_metadata?: UsageMetadata }).usage_metadata;
}
