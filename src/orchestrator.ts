import { query } from '@anthropic-ai/claude-agent-sdk';
import { mcpServersConfig } from './config/mcp.config.js';
import { subagents } from './agents/index.js';
import { ORCHESTRATOR_PROMPT } from './prompts/orchestrator.prompt.js';
import {
  ReviewReport,
  ReviewReportSchema,
  ReviewReportJSONSchema
} from './types/report-types.js';
import { buildSdkEnv } from './utils/sdk-env.js';
import { logger } from './utils/logger.js';
import {
  ReviewError,
  ErrorCodes,
  withRetry,
  withTimeout
} from './utils/error-handler.js';
import { globalRateLimiter } from './utils/rate-limiter.js';

export interface OrchestratorOptions {
  model?: string;
  maxTurns?: number;
  timeoutMs?: number;
  maxRetries?: number;
}

export class CodeReviewOrchestrator {
  private model: string;
  private maxTurns: number;
  private timeoutMs: number;
  private maxRetries: number;

  constructor(options: OrchestratorOptions = {}) {
    this.model =
      options.model ||
      process.env.ANTHROPIC_MODEL ||
      'claude-sonnet-4-5-20250929';
    this.maxTurns = options.maxTurns ?? 25;
    this.timeoutMs = options.timeoutMs ?? 300000;
    this.maxRetries = options.maxRetries ?? 2;
  }

  async reviewPullRequest(
    owner: string,
    repo: string,
    prNumber: number
  ): Promise<ReviewReport> {
    const startTime = Date.now();
    logger.info(`Starting multi-agent review for ${owner}/${repo}#${prNumber}`, {
      model: this.model,
      maxTurns: this.maxTurns
    });

    await globalRateLimiter.acquire(4000);

    try {
      const report = await withRetry(
        () =>
          withTimeout(
            () => this.executeReviewQuery(owner, repo, prNumber, startTime),
            this.timeoutMs,
            `Code review timed out after ${this.timeoutMs}ms for ${owner}/${repo}#${prNumber}`
          ),
        this.maxRetries,
        2000
      );

      logger.info(`Completed review for ${owner}/${repo}#${prNumber}`, {
        totalFiles: report.summary.totalFiles,
        overallScore: report.summary.overallScore,
        durationMs: Date.now() - startTime
      });

      return report;
    } finally {
      globalRateLimiter.release();
    }
  }

  private async executeReviewQuery(
    owner: string,
    repo: string,
    prNumber: number,
    startTime: number
  ): Promise<ReviewReport> {
    const userPrompt = `Conduct a comprehensive multi-agent code review of GitHub Pull Request #${prNumber} in "${owner}/${repo}".

Steps:
1. Fetch the pull request details, changed files, and diffs for ${owner}/${repo} PR #${prNumber} using GitHub MCP tools.
2. Explicitly invoke all three subagents via the Task tool:
   - Use the code-quality-analyzer agent to analyze the PR's changed files.
   - Use the test-coverage-analyzer agent to analyze test coverage and missing tests for the PR's changed files.
   - Use the refactoring-suggester agent to identify refactoring opportunities for the PR's changed files.
3. Aggregate all subagent findings into the final ReviewReport JSON structure with pullRequest: { owner: "${owner}", repo: "${repo}", number: ${prNumber} }.`;

    let structuredOutput: unknown = null;

    try {
      const stream = query({
        prompt: userPrompt,
        options: {
          model: this.model,
          systemPrompt: ORCHESTRATOR_PROMPT,
          mcpServers: mcpServersConfig,
          agents: subagents,
          allowedTools: [
            'Task',
            'Read',
            'Grep',
            'Glob',
            'Skill',
            'mcp__github__*',
            'mcp__eslint__*'
          ],
          permissionMode: 'bypassPermissions',
          allowDangerouslySkipPermissions: true,
          maxTurns: this.maxTurns,
          env: buildSdkEnv(),
          outputFormat: {
            type: 'json_schema',
            schema: ReviewReportJSONSchema
          }
        }
      });

      for await (const message of stream) {
        if (message.type === 'assistant') {
          const content = message.message?.content;
          if (Array.isArray(content)) {
            for (const block of content) {
              if (block.type === 'tool_use') {
                logger.info(`Orchestrator invoking tool: ${block.name}`);
              }
            }
          }
        } else if (message.type === 'result') {
          if (message.subtype === 'success' && message.structured_output) {
            structuredOutput = message.structured_output;
          } else if (message.subtype !== 'success') {
            throw new ReviewError(
              `Orchestrator finished with non-success subtype: ${message.subtype}`,
              ErrorCodes.AGENT_FAILED,
              { subtype: message.subtype }
            );
          }
        }
      }
    } catch (error) {
      if (error instanceof ReviewError) throw error;
      throw new ReviewError(
        `Agent SDK execution failed: ${error instanceof Error ? error.message : String(error)}`,
        ErrorCodes.AGENT_FAILED,
        { cause: error }
      );
    }

    if (!structuredOutput) {
      throw new ReviewError(
        'Orchestrator did not return structured output matching ReviewReportSchema',
        ErrorCodes.STRUCTURED_OUTPUT_FAILED
      );
    }

    const duration = Date.now() - startTime;
    const rawReport = structuredOutput as Record<string, unknown>;
    const existingMetadata =
      (rawReport.metadata as Record<string, unknown> | undefined) || {};

    const normalizedCandidate = {
      ...rawReport,
      pullRequest: { owner, repo, number: prNumber },
      metadata: {
        analyzedAt:
          typeof existingMetadata.analyzedAt === 'string' &&
          existingMetadata.analyzedAt.length > 0
            ? existingMetadata.analyzedAt
            : new Date().toISOString(),
        duration:
          typeof existingMetadata.duration === 'number' &&
          existingMetadata.duration > 0
            ? existingMetadata.duration
            : duration,
        agentVersions:
          existingMetadata.agentVersions &&
          typeof existingMetadata.agentVersions === 'object'
            ? existingMetadata.agentVersions
            : {
                orchestrator: '1.0.0',
                'code-quality-analyzer': '1.0.0',
                'test-coverage-analyzer': '1.0.0',
                'refactoring-suggester': '1.0.0'
              }
      }
    };

    const parsed = ReviewReportSchema.safeParse(normalizedCandidate);
    if (!parsed.success) {
      throw new ReviewError(
        `Review report validation failed: ${parsed.error.message}`,
        ErrorCodes.VALIDATION_FAILED,
        { issues: parsed.error.issues }
      );
    }

    return parsed.data;
  }
}
