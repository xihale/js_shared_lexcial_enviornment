# 实验报告：shared lexical environment 与闭包性能

[MIT License](LICENSE)

---

## 快速开始

### 一键运行 benchmark

```bash
# 使用 bun 运行（推荐）
bun run benchmark

# 或直接运行脚本
bun run-benchmark.mjs
```

这将：
1. 运行 Node.js 和 Bun 的所有 benchmark 场景
2. 生成结果文件到 `results/` 目录
3. 自动生成 Markdown 格式的报告 `results/benchmark-report.md`

### 单独运行

```bash
# 仅运行 Node.js benchmark
npm run benchmark:node

# 仅运行 Bun benchmark
npm run benchmark:bun

# 列出所有场景
npm run list
```

---

## 假设

**H1（现代 runtime 语法差异假设）**
在相同捕获条件下，`function` 与 `=>` 在现代运行时（Node/Bun）中不存在稳定、显著的性能差异（内存与耗时）。

**H2（闭包保留风险假设）**
在长生命周期回调中，若使用会保留重词法环境的闭包（shared lexical environment），其内存占用显著高于非闭包替代方案（`bind`、`fn + args`、`handleEvent`、`state table + id`）。

---

## 过程

### 1) 实验环境与参数

- Runtime：Node `v25.6.1`、Bun `1.3.9`
- 每组重复：`repeats=5`
- 负载参数：
  - `instances=30`
  - `payloadSize=200000`
  - `invocations=120000`
- 指标：
  - 内存：`heapUsed retained(MB)`、`rss retained(MB)`
  - 时间：`total(ms)`（setup + invoke + cleanup）

### 快速运行（推荐）:

```bash
bun run benchmark
```

### 或手动执行:

```bash
node --expose-gc benchmark/run.js --suite --repeats 5 --output results/node.json
bun benchmark/run.js --suite --repeats 5 --output results/bun.json
```

### 2) 场景设计

#### A. 现代 runtime：`function` vs `=>`
- payload capture：两者都捕获大 payload
- this capture：`function.bind(this)` vs arrow lexical this
- no capture：两者都不捕获外部重状态

#### B. 闭包 vs 非闭包替代
- 闭包基线：`closure_shared_context_retained`（重对象进入共享词法环境，轻回调长期存活）
- 替代：
  - `alternative_bind`
  - `alternative_timer_args`
  - `alternative_handle_event`
  - `alternative_state_table`

### 3) 结果

#### A. `function` vs `=>`

**Node (v25.6.1)**

| 场景 | function heapUsed | arrow heapUsed | function total | arrow total |
|---|---:|---:|---:|---:|
| payload capture | 45.79 MB | 45.79 MB | 65.77 ms | 66.14 ms |
| this capture | 45.79 MB | 45.82 MB | 65.40 ms | 66.95 ms |
| no capture | 0.01 MB | 0.01 MB | 30.07 ms | 31.66 ms |

**Bun (1.3.9)**

| 场景 | function heapUsed | arrow heapUsed | function total | arrow total |
|---|---:|---:|---:|---:|
| payload capture | 32.65 MB | 32.65 MB | 32.21 ms | 32.24 ms |
| this capture | 32.65 MB | 32.66 MB | 34.97 ms | 32.70 ms |
| no capture | 0.00 MB | 0.00 MB | 11.81 ms | 11.73 ms |

观察：内存几乎重合；时间有小幅波动且方向不一致（不同 runtime/场景下互有快慢）。

#### B. 闭包 vs 非闭包替代

**Node (v25.6.1)**

| 场景 | heapUsed retained | rss retained |
|---|---:|---:|
| closure baseline | 45.80 MB | 55.06 MB |
| bind | 0.02 MB | 9.26 MB |
| timer args | 0.02 MB | 9.30 MB |
| handleEvent | 0.02 MB | 9.23 MB |
| state table + id | 0.02 MB | 9.26 MB |

闭包基线相对替代方案（heapUsed）约 **2290x** 更高。

**Bun (1.3.9)**

| 场景 | heapUsed retained | rss retained |
|---|---:|---:|
| closure baseline | 32.65 MB | 52.88 MB |
| bind | 0.61 MB | 38.55 MB |
| timer args | 0.60 MB | 38.55 MB |
| handleEvent | 0.61 MB | 38.70 MB |
| state table + id | 0.61 MB | 39.04 MB |

闭包基线相对替代方案（heapUsed）约 **53.5x ~ 54.4x** 更高。

---

## 结论

1. **H1 成立**：在现代 runtime 下，`function` 与 `=>` 在相同捕获条件中没有稳定、显著的性能差异。
2. **H2 成立**：长生命周期场景下，保留重词法环境的闭包会显著放大内存占用；非闭包替代方案明显更省内存。
3. 性能关键不在语法形式本身，而在：
   - 是否捕获重状态
   - 词法环境生命周期是否被长期回调延长

---

## 附录：数据解读方法说明

### A. 指标计算口径

每次场景运行采集 3 个内存快照：

- `baseline`：安装回调前（已尝试 GC）
- `afterInstall`：安装回调并执行后（已尝试 GC）
- `afterCleanup`：清理回调后（已尝试 GC）

计算方式：

- `retained = afterInstall - baseline`
- `postCleanupDelta = afterCleanup - baseline`

本报告主表使用的是 `retained`，因为它直接反映“场景活跃时额外占用多少内存”。

### B. 指标优先级（怎么读）

1. **`heapUsed retained`（主指标）**：最能反映 JS 层对象保留。
2. **`total` / `invoke`（次指标）**：用于观察是否有稳定耗时优势。
3. **`rss retained`（辅指标）**：受运行时分配器与归还策略影响较大，只做辅助判断。

### C. 假设判定规则

#### H1（`function` vs `=>`）
按“同场景成对比较”：
- 先看 `heapUsed retained` 是否接近（本实验中差值接近 0）。
- 再看 `total`/`invoke` 是否只有小幅波动，且跨 runtime 不呈现同方向稳定优势。

若满足以上两点，则判定为“无稳定显著差异”。

#### H2（闭包 vs 非闭包替代）
按“闭包基线 vs 替代方案”比较：
- 以 `heapUsed retained` 的倍率为核心：`ratio = closure_baseline / alternative`。
- 本实验 Node 约 `2290x`，Bun 约 `53.5x~54.4x`，均为数量级差异。

若两个 runtime 都出现明显数量级差异，则判定 H2 成立。

### D. 为什么要同时看 Node 与 Bun

- 两者引擎与内存策略不同（V8 vs JSC），绝对值可能不同。
- 若结论在两者都成立，说明不是某一引擎偶然行为，结论更稳健。

### E. 注意事项

- `rss` 不能单独用于“是否泄漏”的结论。
- 重复次数为 5，已可用于趋势判断，但不等价于统计学显著性检验。
- 若用于生产决策，建议在目标业务负载与真实生命周期下追加压测。
