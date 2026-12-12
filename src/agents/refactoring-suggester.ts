import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { REFACTORING_SUGGESTER_PROMPT } from '../prompts/refactoring-suggester.prompt.js';

export const refactoringSuggesterAgent: AgentDefinition = {
  description:
    'Specialized refactoring advisor that identifies opportunities to extract functions, modernize syntax, simplify complex logic, improve naming, and apply clean design patterns with concrete before/after code examples.',
  prompt: REFACTORING_SUGGESTER_PROMPT,
  tools: ['Read', 'Grep', 'Glob', 'Skill'],
  model: 'inherit'
};
