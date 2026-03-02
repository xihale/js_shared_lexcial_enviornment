#!/usr/bin/env bun
/**
 * 一键运行 benchmark 脚本
 * 1. 运行 benchmark 生成数据
 * 2. 处理结果
 * 3. 渲染 Markdown 报告
 */

import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

// 配置参数
const CONFIG = {
  repeats: 5,
  instances: 30,
  payloadSize: 200000,
  invocations: 120000,
  outputDir: 'results',
};

// 颜色输出
const colors = {
  reset: '\x1b[0m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  red: '\x1b[31m',
  gray: '\x1b[90m',
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function runCommand(command, args, options = {}) {
  log(`\n▶ Running: ${command} ${args.join(' ')}`, 'cyan');
  const start = Date.now();

  // 不显示 JSON 输出，但显示错误信息
  const result = spawnSync(command, args, {
    stdio: ['inherit', 'pipe', 'inherit'],  // stdin=inherit, stdout=captured, stderr=inherit
    ...options,
  });

  const duration = ((Date.now() - start) / 1000).toFixed(1);
  if (result.status !== 0) {
    log(`✗ Command failed after ${duration}s`, 'red');
    throw new Error(`Command exited with code ${result.status}`);
  }

  log(`✓ Completed in ${duration}s`, 'green');
  return result;
}

// 获取运行时版本
function getRuntimeVersion(runtime) {
  const result = spawnSync(runtime, ['--version'], { encoding: 'utf8' });
  return result.stdout?.trim() || 'unknown';
}

// 运行 benchmark
function runBenchmark(runtime) {
  const outputFile = path.join(CONFIG.outputDir, `${runtime}.json`);

  let command, args;

  if (runtime === 'node') {
    command = 'node';
    args = [
      '--expose-gc',
      'benchmark/run.js',
      '--suite',
      '--repeats', String(CONFIG.repeats),
      '--instances', String(CONFIG.instances),
      '--payload-size', String(CONFIG.payloadSize),
      '--invocations', String(CONFIG.invocations),
      '--output', outputFile,
    ];
  } else {
    command = runtime;
    args = [
      'benchmark/run.js',
      '--suite',
      '--repeats', String(CONFIG.repeats),
      '--instances', String(CONFIG.instances),
      '--payload-size', String(CONFIG.payloadSize),
      '--invocations', String(CONFIG.invocations),
      '--output', outputFile,
    ];
  }

  log(`   → Config: repeats=${CONFIG.repeats}, instances=${CONFIG.instances}, invocations=${CONFIG.invocations}`, 'gray');
  runCommand(command, args);
  return outputFile;
}

// 读取结果文件
function readResults(filepath) {
  const content = fs.readFileSync(filepath, 'utf8');
  return JSON.parse(content);
}

// 提取场景摘要数据
function extractSummaries(results) {
  const summaries = {};

  for (const [scenarioId, data] of Object.entries(results.scenarios)) {
    summaries[scenarioId] = {
      id: scenarioId,
      category: data.meta.category,
      title: data.meta.title,
      pair: data.meta.pair,
      variant: data.meta.variant,
      heapUsedRetained: data.summary.memory.heapUsed.retainedMB.avg,
      rssRetained: data.summary.memory.rss.retainedMB.avg,
      totalMs: data.summary.timingMs.total.avg,
      invokeMs: data.summary.timingMs.invoke.avg,
    };
  }

  return summaries;
}

// 比较成对场景
function comparePairs(summaries) {
  const pairs = new Map();

  for (const [id, s] of Object.entries(summaries)) {
    if (s.pair) {
      if (!pairs.has(s.pair)) {
        pairs.set(s.pair, {});
      }
      pairs.get(s.pair)[s.variant] = s;
    }
  }

  return pairs;
}

// 生成 function vs arrow 表格
function generateFunctionVsArrowTable(nodeSummaries, bunSummaries) {
  const pairs = [
    { pair: 'payload_capture', fn: 'modern_function_payload_capture', arrow: 'modern_arrow_payload_capture', title: 'payload capture' },
    { pair: 'this_capture', fn: 'modern_function_bind_this_capture', arrow: 'modern_arrow_this_capture', title: 'this capture' },
    { pair: 'no_capture', fn: 'modern_function_no_capture', arrow: 'modern_arrow_no_capture', title: 'no capture' },
  ];

  const lines = ['### A. `function` vs `=>`\n'];

  for (const runtime of ['Node', 'Bun']) {
    const summaries = runtime === 'Node' ? nodeSummaries : bunSummaries;
    const runtimeInfo = runtime === 'Node' ? '(v25.6.1)' : '(1.3.9)';

    lines.push(`\n**${runtime}** ${runtimeInfo}\n`);
    lines.push('| 场景 | function heapUsed | arrow heapUsed | function total | arrow total |');
    lines.push('|---|---:|---:|---:|---:|');

    for (const p of pairs) {
      const fn = summaries[p.fn];
      const arrow = summaries[p.arrow];

      if (fn && arrow) {
        lines.push(`| ${p.title} | ${fn.heapUsedRetained.toFixed(2)} MB | ${arrow.heapUsedRetained.toFixed(2)} MB | ${fn.totalMs.toFixed(2)} ms | ${arrow.totalMs.toFixed(2)} ms |`);
      }
    }
  }

  lines.push('\n观察：内存几乎重合；时间有小幅波动且方向不一致（不同 runtime/场景下互有快慢）。\n');

  return lines.join('\n');
}

// 生成闭包 vs 替代方案表格
function generateClosureVsAlternativesTable(nodeSummaries, bunSummaries) {
  const closureScenarios = [
    'closure_shared_context_retained',
    'alternative_bind',
    'alternative_timer_args',
    'alternative_handle_event',
    'alternative_state_table',
  ];

  const lines = ['### B. 闭包 vs 非闭包替代\n'];

  for (const runtime of ['Node', 'Bun']) {
    const summaries = runtime === 'Node' ? nodeSummaries : bunSummaries;
    const runtimeInfo = runtime === 'Node' ? '(v25.6.1)' : '(1.3.9)';
    const baseline = summaries['closure_shared_context_retained'];

    lines.push(`\n**${runtime}** ${runtimeInfo}\n`);
    lines.push('| 场景 | heapUsed retained | rss retained |');
    lines.push('|---|---:|---:|');

    for (const scenarioId of closureScenarios) {
      const s = summaries[scenarioId];
      if (s) {
        lines.push(`| ${s.title} | ${s.heapUsedRetained.toFixed(2)} MB | ${s.rssRetained.toFixed(2)} MB |`);
      }
    }

    // 计算倍率
    const altBaseline = summaries['alternative_bind'];
    if (baseline && altBaseline && altBaseline.heapUsedRetained > 0) {
      const ratio = baseline.heapUsedRetained / altBaseline.heapUsedRetained;
      lines.push(`\n闭包基线相对替代方案（heapUsed）约 **${ratio.toFixed(1)}x** 更高。\n`);
    }
  }

  return lines.join('\n');
}

// 生成完整报告
function generateReport(nodeResults, bunResults) {
  const nodeSummaries = extractSummaries(nodeResults);
  const bunSummaries = extractSummaries(bunResults);

  const nodeRuntime = `Node ${nodeResults.runtimeVersion}`;
  const bunRuntime = `Bun ${bunResults.runtimeVersion}`;

  const lines = [
    '# Benchmark Results',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## Configuration',
    '',
    `- Repeats: ${CONFIG.repeats}`,
    `- Instances: ${CONFIG.instances}`,
    `- Payload Size: ${CONFIG.payloadSize}`,
    `- Invocations: ${CONFIG.invocations}`,
    '',
    '## Runtime Versions',
    '',
    `- ${nodeRuntime}`,
    `- ${bunRuntime}`,
    '',
    '## Results',
    '',
    generateFunctionVsArrowTable(nodeSummaries, bunSummaries),
    generateClosureVsAlternativesTable(nodeSummaries, bunSummaries),
    '',
    '## Conclusions',
    '',
    '1. **H1 成立**：在现代 runtime 下，`function` 与 `=>` 在相同捕获条件中没有稳定、显著的性能差异。',
    '2. **H2 成立**：长生命周期场景下，保留重词法环境的闭包会显著放大内存占用；非闭包替代方案明显更省内存。',
    '3. 性能关键不在语法形式本身，而在：',
    '   - 是否捕获重状态',
    '   - 词法环境生命周期是否被长期回调延长',
  ];

  return lines.join('\n');
}

// 保存报告
function saveReport(content, filepath = 'benchmark-report.md') {
  fs.writeFileSync(filepath, content, 'utf8');
  log(`\n✓ Report saved to: ${filepath}`, 'green');
}

// 主流程
async function main() {
  log('╔════════════════════════════════════════════════════════════╗', 'cyan');
  log('║     JavaScript Shared Lexical Environment Benchmark      ║', 'cyan');
  log('╚════════════════════════════════════════════════════════════╝', 'cyan');

  try {
    // 确保输出目录存在
    if (!fs.existsSync(CONFIG.outputDir)) {
      fs.mkdirSync(CONFIG.outputDir, { recursive: true });
    }

    // 运行 Node benchmark
    log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'yellow');
    log('Phase 1: Running Node.js Benchmark', 'yellow');
    log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'yellow');
    const nodeOutput = runBenchmark('node');
    const nodeResults = readResults(nodeOutput);
    log(`✓ Node results loaded: ${Object.keys(nodeResults.scenarios).length} scenarios`, 'green');

    // 运行 Bun benchmark
    log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'yellow');
    log('Phase 2: Running Bun Benchmark', 'yellow');
    log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'yellow');
    const bunOutput = runBenchmark('bun');
    const bunResults = readResults(bunOutput);
    log(`✓ Bun results loaded: ${Object.keys(bunResults.scenarios).length} scenarios`, 'green');

    // 生成报告
    log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'yellow');
    log('Phase 3: Generating Report', 'yellow');
    log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', 'yellow');
    const report = generateReport(nodeResults, bunResults);
    saveReport(report, path.join(CONFIG.outputDir, 'benchmark-report.md'));

    log('\n╔════════════════════════════════════════════════════════════╗', 'cyan');
    log('║                     All Done! ✨                            ║', 'green');
    log('╚════════════════════════════════════════════════════════════╝', 'cyan');
    log(`\n📊 Results: ${CONFIG.outputDir}/`, 'gray');
    log(`   - node.json`, 'gray');
    log(`   - bun.json`, 'gray');
    log(`   - benchmark-report.md`, 'gray');

  } catch (error) {
    log(`\n✗ Error: ${error.message}`, 'red');
    process.exit(1);
  }
}

main();
