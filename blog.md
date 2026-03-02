# 不要滥用闭包

## 背景

这篇文章是我对于 [把闭包改成 bind 后产生巨大内存优化 - Claude Code OSS](https://x.com/jarredsumner/status/2017825694731145388) 所产生的讨论中的一些思考、以及一些错误和探索中所得的结果。

首先介绍一下 `shared lexical environment`。

[Emulating private methods with closures - MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Closures#emulating_private_methods_with_closures)
简单解释就是，一个 `lexcial environment` 如果包含多个闭包，那么根据静态分析所捕获到的变量会统一、合并地包在一个大的 `Context` 中，这是所有闭包捕获变量的并集。（正如上面链接中的那个例子，可以理解为此处的 `Context` 约等于 `counter`）

不过这个等下再谈，先谈谈两种闭包中的一些区别。

## `function` 和 `=>` 的区别

为了方便，我们喜欢使用 Js 中闭包这一特性，同理，我们很喜欢 `=>` 闭包，因为他很简洁。

这两种闭包有很多区别，总的来说，`function` 更像是父函数的孩子，而 `=>` 更像是父函数的分身。`function` 是一个完整、独立的个体，却又与父函数有着相同的 context，而 `=>` 不只是有着相同的 context，他们连 `this` 也是一样，以及调用这个闭包是无法传递 arguments 的。

具体可以看 [Arrow function expressions - MDN](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Functions/Arrow_functions)
在这里主要区别是，使用 `=>` 会导致更多的变量捕获，不过由于现代引擎会进行大量优化和静态分析，虽然他们语义不同，但最终他们的表现是等价的。

结论：是在现代环境下，这两种想用那种就用哪种；而如果想在语义上更约束、标准就选用 `function`。

## 长生命周期场景下尽量不要用闭包

由于 `shared lexcial environment`机制，一个环境中所捕获的变量是所有闭包的并集，而这个 `Context` 存活的时间却是这些闭包中存活时间最长的那个，尽管那个闭包可能只捕获了一个微不足道的小变量，整个大 `Context` 也会随之在整个生命周期中存活，甚至某些情况下这些闭包时间无限久，就会造成严重的内存泄漏。

当然，可以用以下一些替代方案。

### `bind`

```diff
- signal.addEventListener('abort', () => controller.abort());
- const timeout = setTimeout(() => controller.abort(), 5_000);
+ const abort = controller.abort.bind(controller);
+ signal.addEventListener('abort', abort);
+ const timeout = setTimeout(abort, 5_000);
```

`bind` 可以把 `this` 绑定为 `controller`，避免为了调用方法而额外创建闭包导致 `Context` 空间、时间线的污染。

### `setTimeout` / `setInterval` 传参

```diff
- const timeout = setTimeout(() => abortWithReason(controller, reason), ms);
+ const timeout = setTimeout(abortWithReason, ms, controller, reason);
+
+ function abortWithReason(controller, reason) {
+   controller.abort(reason);
+ }
```

定时器支持额外参数，把状态显式作为参数传递，避免通过闭包捕获外层变量。

### `handleEvent` 对象监听器（DOM）

```diff
- signal.addEventListener('abort', () => controller.abort());
+ const abortListener = {
+   controller,
+   handleEvent() {
+     this.controller.abort();
+   },
+ };
+ signal.addEventListener('abort', abortListener);
```

把状态挂在对象字段上，监听逻辑写成对象方法，不依赖外层词法环境；同时也更方便 `removeEventListener`。

### 状态表 + ID（适合超长生命周期任务）

```diff
- scheduler.enqueue(() => runJob(jobConfig, cache));
+ const jobId = Symbol('job');
+ stateTable.set(jobId, { jobConfig, cache });
+ scheduler.enqueue(runJobById, jobId);
+
+ function runJobById(jobId) {
+   const state = stateTable.get(jobId);
+   if (!state) return;
+   runJob(state.jobConfig, state.cache);
+ }
```

把“重状态”移到可控容器（如 `Map`/`WeakMap`），回调只传轻量 ID，减少 shared lexical environment 带来的保留风险。

## 附录

有一份 AI 弄的附带的实验报告，在 [xihale/js_shared_lexcial_enviornment](https://github.com/xihale/js_shared_lexcial_enviornment)
