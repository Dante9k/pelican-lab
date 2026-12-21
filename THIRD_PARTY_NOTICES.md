# Benchmark data and attribution

The application bundles small, fixed excerpts from the following public evaluation datasets. The snapshots were retrieved on **2026-12-21**. Only questions, options and final reference answers are included; published solutions and chain-of-thought explanations are not included. No dataset is downloaded at runtime.

## GSM8K

- Publisher: OpenAI; Cobbe et al., _Training Verifiers to Solve Math Word Problems_.
- Source: [grade-school-math](https://github.com/openai/grade-school-math).
- Data: `grade_school_math/data/test.jsonl` on the upstream `master` branch.
- Bundled file: `src/benchmarks/data/gsm8k.json`.
- Fixed **zero-based** test row indices: 7, 97, 194, 291, 388, 485, 582, 679, 776, 873, 970, 1067.
- Questions are preserved; final answers are extracted from the text after `####`.
- License: MIT. The upstream copyright and permission notice are retained in [licenses/GSM8K-MIT.txt](./licenses/GSM8K-MIT.txt).

## BIG-Bench Hard (BBH)

- Authors: Mirac Suzgun and collaborators, _Challenging BIG-Bench Tasks and Whether Chain-of-Thought Can Solve Them_.
- Source: [BIG-Bench-Hard](https://github.com/suzgunmirac/BIG-Bench-Hard).
- Data: `bbh/*.json` on the upstream `main` branch.
- Bundled file: `src/benchmarks/data/bbh.json`.
- Tasks: `boolean_expressions`, `logical_deduction_three_objects`, `date_understanding`, `tracking_shuffled_objects_three_objects`.
- Fixed **zero-based** example indices: 3, 23, 73 from each task. Original input and target fields are retained; the runtime grader normalizes a single option's parentheses.
- License: MIT. The upstream notice is retained in [licenses/BBH-MIT.txt](./licenses/BBH-MIT.txt).

## MMLU-Pro

- Publisher: TIGER-Lab / TIGER-AI-Lab; Wang et al., _MMLU-Pro: A More Robust and Challenging Multi-Task Language Understanding Benchmark_.
- Source: [TIGER-Lab/MMLU-Pro dataset](https://huggingface.co/datasets/TIGER-Lab/MMLU-Pro).
- Bundled file: `src/benchmarks/data/mmlu-pro.json`.
- Split: **validation**, not test. The first two questions in each of biology, business, economics, history, physics and psychology, in the publisher's validation-row order at retrieval time. Each row retains its published `question_id`, category, question, options and answer letter. Option whitespace is trimmed; the original choices, including `N/A` placeholders, are retained.
- License: the publisher's dataset card declares `license: mit`. A complete copy of that card is retained in [licenses/MMLU-Pro-DATASET-CARD.md](./licenses/MMLU-Pro-DATASET-CARD.md); the MIT permission text is included in [licenses/MMLU-Pro-MIT.txt](./licenses/MMLU-Pro-MIT.txt). This declaration concerns the dataset; no code from the separately licensed MMLU-Pro repository is bundled.

## Local questions and evaluation protocol

Instruction-following, code-understanding, JSON and retrieval questions are original to this application. IFEval, HumanEval/EvalPlus, LiveCodeBench, SWE-bench and RULER are linked for methodology or further reference; their datasets, execution harnesses or official evaluation protocols are not bundled here.

The local catalog version is `pelican-economy-v1`. Quick mode selects one fixed question per enabled suite. Expanded mode selects three evenly spaced questions from each bundled suite. Both modes use zero-shot direct-answer prompts. Reports contain the exact selected question definitions and reference answers so that historical results remain interpretable even when the catalog changes. The checked-in JSON files, rather than the current state of upstream branches, are the source of truth for this version.

These small-sample checks are not official benchmark scores and do not reproduce official few-shot, chain-of-thought, code-execution or agent-based settings. No affiliation or endorsement by the dataset authors is implied.
