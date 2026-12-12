import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { codeQualityAnalyzerAgent } from './code-quality-analyzer.js';
import { testCoverageAnalyzerAgent } from './test-coverage-analyzer.js';
import { refactoringSuggesterAgent } from './refactoring-suggester.js';

export { codeQualityAnalyzerAgent, testCoverageAnalyzerAgent, refactoringSuggesterAgent };

export const subagents: Record<string, AgentDefinition> = {
  'code-quality-analyzer': codeQualityAnalyzerAgent,
  'test-coverage-analyzer': testCoverageAnalyzerAgent,
  'refactoring-suggester': refactoringSuggesterAgent
};
