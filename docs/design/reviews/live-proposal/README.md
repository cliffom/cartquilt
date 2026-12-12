# Live proposal review · #282

At 1024 × 768, the same disposable Willow Bank scene shows a proposed water strip at (4, 1) through (7, 1). The [browser test](../../../../tests/e2e/live-proposal.spec.mjs) supplies the Live transport to the release workbench. On 7b53052 the status announced Blockout unsaved and enabled Save. The revised view keeps both saved indicators, names the agent proposal and reserves a separate decision for it.

![Before, proposal counted as a human draft](before.png)

![After, scoped decision over a clean scene](after.png)

The [packaged scenario](../../../../tests/desktop-live.mjs) uses the desktop transport and real project files. It compares decisions with MCP, including a concurrent writer, a replaced candidate, a retained draft and repeated requests. The [Go guard test](../../../../internal/mcpserver/live_review_test.go) races dismissal and acceptance and exercises a lost reply. Physical touch and assistive technology require separate manual verification.
