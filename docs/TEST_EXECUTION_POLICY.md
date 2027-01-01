# Test execution policy — 2027-01-01

- Local-first order: EVPC when available, sgserver for functional/visual tests when EVPC unavailable, then Cloud PC if neither works. Use actual equivalent test inputs and preserve assertions, timeouts, and receipts.
- Performance: EVPC first, then Cloud PC if unavailable; label the machine and renderer. sgserver is not used for routine performance tests. A one-time owner-requested measurement is not a standing exception.
- GitHub: keep Pages source/build/deploy and any externally mandatory checks unchanged. Optional hosted evidence workflows are manual-only; use only when genuinely necessary and explicitly authorized. Do not run or retry optional hosted tests routinely, and do not bypass a required check.
- Before publishing a tested change, retain two applicable positive checks of the current product source, plus actual verification of the parameterless public game after deployment. Failed or cancelled runs are not positive evidence. No test logic or acceptance threshold is changed by the trigger policy.
