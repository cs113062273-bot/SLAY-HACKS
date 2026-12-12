# Launch threshold amendment

Recorded December 12, 2026 at 10:25 Taipei time, after selection and before running the frozen verifier. The first anonymous allowance probe in [the allowance log](allowance.jsonl) found 798 free OpenAlex credits and zero prepaid balance. The 800-credit operational gate would have postponed the run until the next reset. The amended gate is 795 free credits with the same zero-prepaid requirement. The earlier waiter was stopped before it created a run lock.

The 14 selected papers, source freeze `054ec1d`, empty start cache, time budgets, selection rule and review targets in [the protocol](PROTOCOL.md) remain fixed. Only the allowance waiter uses the amended threshold. The execution record includes the actual free-credit count at launch.
