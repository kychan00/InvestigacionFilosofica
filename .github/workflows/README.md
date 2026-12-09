# Temporary isolated Spark QA harness

This is not a release branch. Do not merge. Candidate source: 107eb61cc349a8e148cba9905af48207578b5937.
Only the dedicated Spark Session workflow may run on qa/workspace-spark-107eb61. The workflow checks out the exact candidate, not this harness snapshot. Other workflow definitions are intentionally absent from this isolated QA snapshot; the PR retains all of them. No branch reference may be created or advanced without explicit execution authorization. No billing, production credentials, deploy, or automatic retry.
