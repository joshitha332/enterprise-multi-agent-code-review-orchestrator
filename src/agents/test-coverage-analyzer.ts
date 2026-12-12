import type { AgentDefinition } from '@anthropic-ai/claude-agent-sdk';
import { TEST_COVERAGE_ANALYZER_PROMPT } from '../prompts/test-coverage-analyzer.prompt.js';

export const testCoverageAnalyzerAgent: AgentDefinition = {
  description:
    'Specialized test coverage analyzer that maps source functions, classes, and branches against existing test files, estimates test coverage percentage, identifies untested paths, and writes concrete test cases with meaningful assertions.',
  prompt: TEST_COVERAGE_ANALYZER_PROMPT,
  tools: ['Read', 'Grep', 'Glob', 'Skill'],
  model: 'inherit'
};
