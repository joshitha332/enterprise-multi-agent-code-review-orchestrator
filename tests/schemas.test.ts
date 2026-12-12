import { describe, it, expect } from 'vitest';
import { ZodError } from 'zod';
import {
  CodeQualityResultSchema,
  TestCoverageResultSchema,
  RefactoringSuggestionSchema,
  ReviewReportSchema,
  ReviewReportJSONSchema
} from '../src/types/index.js';
import {
  withRetry,
  withTimeout,
  ReviewError,
  ErrorCodes
} from '../src/utils/error-handler.js';
import { RateLimiter } from '../src/utils/rate-limiter.js';

describe('Zod Schema Validation', () => {
  const validCodeQuality = {
    file: 'src/app.ts',
    issues: [
      {
        line: 12,
        severity: 'high' as const,
        category: 'security' as const,
        description: 'Unsanitized user input passed to query',
        suggestion: 'Use parameterized queries'
      }
    ],
    overallScore: 82,
    summary: 'One high severity security issue found.'
  };

  const validTestCoverage = {
    file: 'src/app.ts',
    hasTests: true,
    testFiles: ['tests/app.test.ts'],
    untestedPaths: [
      {
        type: 'branch' as const,
        location: 'handleLogin:24',
        priority: 'high' as const,
        reasoning: 'Error branch on invalid token is untested',
        suggestedTest: 'expect(() => handleLogin("")).toThrow()'
      }
    ],
    coverageEstimate: 75,
    summary: 'Core happy paths tested; error branches missing.'
  };

  const validRefactoring = {
    file: 'src/app.ts',
    suggestions: [
      {
        type: 'extract-function' as const,
        location: 'processOrder:10-45',
        impact: 'medium' as const,
        description: 'Extract validation logic into a dedicated helper',
        before: 'if (!order.id || !order.items.length) { throw new Error(); }',
        after: 'validateOrder(order);',
        benefits: 'Improves readability and unit testability'
      }
    ],
    summary: 'One extract-function opportunity identified.'
  };

  it('accepts valid schemas and complete ReviewReport', () => {
    expect(() => CodeQualityResultSchema.parse(validCodeQuality)).not.toThrow();
    expect(() => TestCoverageResultSchema.parse(validTestCoverage)).not.toThrow();
    expect(() => RefactoringSuggestionSchema.parse(validRefactoring)).not.toThrow();

    const validReport = {
      pullRequest: { owner: 'udacity', repo: 'cd14715-simple-todo-app', number: 1 },
      fileReviews: [
        {
          file: 'src/app.ts',
          codeQuality: validCodeQuality,
          testCoverage: validTestCoverage,
          refactorings: validRefactoring
        }
      ],
      summary: {
        totalFiles: 1,
        overallScore: 82,
        criticalIssues: 1,
        highPriorityTests: 1,
        refactoringOpportunities: 1
      },
      recommendations: [
        {
          priority: 'high' as const,
          category: 'security',
          description: 'Sanitize input in src/app.ts',
          files: ['src/app.ts']
        }
      ],
      metadata: {
        analyzedAt: new Date().toISOString(),
        duration: 1234,
        agentVersions: { orchestrator: '1.0.0' }
      }
    };

    expect(() => ReviewReportSchema.parse(validReport)).not.toThrow();
  });

  it('rejects invalid data with ZodError', () => {
    expect(() =>
      CodeQualityResultSchema.parse({ ...validCodeQuality, overallScore: 150 })
    ).toThrow(ZodError);

    expect(() =>
      TestCoverageResultSchema.parse({ ...validTestCoverage, coverageEstimate: -5 })
    ).toThrow(ZodError);
  });

  it('handles boundary values (0 and 100) and empty arrays', () => {
    expect(() =>
      CodeQualityResultSchema.parse({
        file: 'src/empty.ts',
        issues: [],
        overallScore: 100,
        summary: 'Clean file.'
      })
    ).not.toThrow();

    expect(() =>
      TestCoverageResultSchema.parse({
        file: 'src/empty.ts',
        hasTests: false,
        testFiles: [],
        untestedPaths: [],
        coverageEstimate: 0,
        summary: 'No tests.'
      })
    ).not.toThrow();
  });

  it('exports valid JSON schema for SDK structured outputs', () => {
    expect(ReviewReportJSONSchema).toBeDefined();
    const serialized = JSON.stringify(ReviewReportJSONSchema);
    expect(serialized).toContain('pullRequest');
    expect(serialized).toContain('fileReviews');
    expect(serialized).toContain('summary');
  });
});

describe('Production Utilities (ErrorHandler & RateLimiter)', () => {
  it('retries transient failures and throws RETRY_EXHAUSTED on failure', async () => {
    let attempts = 0;
    const res = await withRetry(async () => {
      attempts += 1;
      if (attempts < 2) throw new Error('Transient');
      return 'ok';
    }, 3, 10);
    expect(res).toBe('ok');

    await expect(
      withRetry(async () => {
        throw new Error('Fail');
      }, 2, 10)
    ).rejects.toMatchObject({ code: ErrorCodes.RETRY_EXHAUSTED });
  });

  it('rejects with AGENT_TIMEOUT when operation exceeds timeoutMs', async () => {
    await expect(
      withTimeout(() => new Promise((r) => setTimeout(r, 200)), 20, 'Timed out')
    ).rejects.toBeInstanceOf(ReviewError);
  });

  it('enforces sliding window and concurrent limits in RateLimiter', async () => {
    const limiter = new RateLimiter({
      maxRequestsPerMinute: 2,
      maxTokensPerMinute: 5000,
      maxConcurrent: 2
    });
    await limiter.acquire(1000);
    await limiter.acquire(1000);
    expect(limiter.canProceed(1000)).toBe(false);
    limiter.release();
    limiter.release();
    expect(limiter.getStatus().activeRequests).toBe(0);
  });
});
