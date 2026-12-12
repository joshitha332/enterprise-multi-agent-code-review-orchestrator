import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { CODE_QUALITY_ANALYZER_PROMPT } from '../prompts/code-quality-analyzer.prompt.js';

export const codeQualityAnalyzerAgent: AgentDefinition = {
  description:
    'Specialized code quality analyzer that inspects pull request files for security vulnerabilities, performance bottlenecks, bug risks, maintainability concerns, and coding best practices using ESLint and Claude Skills.',
  prompt: CODE_QUALITY_ANALYZER_PROMPT,
  tools: ['Read', 'Grep', 'Glob', 'Skill'],
  model: 'inherit'
};
