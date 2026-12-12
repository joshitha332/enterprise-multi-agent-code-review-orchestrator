import * as dotenv from 'dotenv';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { CodeReviewOrchestrator } from './orchestrator.js';
import { ReportGenerator, logger, formatError } from './utils/index.js';

dotenv.config();

async function main(): Promise<void> {
  const [owner, repo, prStr] = process.argv.slice(2);

  if (!owner || !repo || !prStr) {
    console.error('Error: Missing required arguments.');
    console.error('Usage: npm run dev -- <owner> <repo> <pr-number>');
    console.error('Example: npm run dev -- udacity cd14715-simple-todo-app 1');
    process.exit(1);
  }

  const prNumber = Number.parseInt(prStr, 10);
  if (Number.isNaN(prNumber) || prNumber <= 0 || String(prNumber) !== prStr.trim()) {
    console.error(`Error: Invalid PR number "${prStr}". PR number must be a positive integer.`);
    process.exit(1);
  }

  const hasAnthropicAPI = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  const hasAWSKeys = Boolean(
    process.env.AWS_ACCESS_KEY_ID?.trim() &&
      process.env.AWS_SECRET_ACCESS_KEY?.trim()
  );

  if (hasAWSKeys && !process.env.AWS_REGION?.trim()) {
    console.error('Error: AWS_REGION is required when using AWS Bedrock credentials.');
    process.exit(1);
  }

  if (!hasAnthropicAPI && !hasAWSKeys) {
    console.error('Error: Authentication credentials are required. Set ANTHROPIC_API_KEY or AWS credentials.');
    process.exit(1);
  }

  console.log(
    hasAnthropicAPI
      ? '🔐 Using Anthropic API authentication'
      : '🔐 Using AWS Bedrock authentication'
  );

  const model = process.env.ANTHROPIC_MODEL?.trim();
  if (!model) {
    console.error('Error: ANTHROPIC_MODEL environment variable is required.');
    console.error('  - For Anthropic API: ANTHROPIC_MODEL=claude-sonnet-4-5-20250929');
    console.error('  - For AWS Bedrock:   ANTHROPIC_MODEL=us.anthropic.claude-sonnet-4-5-20250929-v1:0');
    process.exit(1);
  }

  if (!process.env.GITHUB_TOKEN?.trim()) {
    console.error(
      'Error: GITHUB_TOKEN environment variable is required to authenticate with the GitHub MCP server.'
    );
    console.error('Set GITHUB_TOKEN in your .env file or environment (e.g., GITHUB_TOKEN=ghp_...).');
    process.exit(1);
  }

  try {
    logger.info(`Initializing code review for ${owner}/${repo} PR #${prNumber}`);

    const orchestrator = new CodeReviewOrchestrator({ model });
    const report = await orchestrator.reviewPullRequest(owner, repo, prNumber);

    const reportGenerator = new ReportGenerator();
    const reportsDir = path.resolve(process.cwd(), 'reports');
    await fs.mkdir(reportsDir, { recursive: true });

    const baseName = `${owner}_${repo}_${prNumber}`;
    const jsonPath = path.join(reportsDir, `${baseName}.json`);
    const mdPath = path.join(reportsDir, `${baseName}.md`);
    const htmlPath = path.join(reportsDir, `${baseName}.html`);

    await Promise.all([
      fs.writeFile(jsonPath, reportGenerator.generateJSONReport(report), 'utf-8'),
      fs.writeFile(mdPath, reportGenerator.generateMarkdownReport(report), 'utf-8'),
      fs.writeFile(htmlPath, reportGenerator.generateHTMLReport(report), 'utf-8')
    ]);

    console.log(`\n✅ Code review completed for ${owner}/${repo} PR #${prNumber}`);
    console.log(`   Overall Score: ${report.summary.overallScore}/100`);
    console.log(`   Files Reviewed: ${report.summary.totalFiles}`);
    console.log(`   Reports saved to:`);
    console.log(`   - ${jsonPath}`);
    console.log(`   - ${mdPath}`);
    console.log(`   - ${htmlPath}`);
  } catch (error) {
    logger.error('Code review failed', { error: formatError(error) });
    console.error(`\n❌ Code review failed: ${formatError(error)}`);
    process.exit(1);
  }
}

main();
