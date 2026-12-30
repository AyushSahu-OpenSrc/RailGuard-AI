# Independent Archive Review — v1.0.0 release candidate

This source snapshot is from the user's `RailGuard_AI_Final.zip` dated December 30, 2026. All railway data and analytics are synthetic, dimensionless research fixtures. No live railway integration, engineering validation, or production safety certification is claimed.

## Review evidence
- 67 Python files parsed successfully using Python 3.12.
- Nine existing ML assertion tests were invoked directly (without pytest); all passed. The synthetic provenance rejection guard also passed.
- Inspected the 16 supplied screenshots: consistent light glassmorphism; screenshot evidence is not a live browser test.
- Full backend/ML/FE CI, database migrations, lint, type checking and real UI interactions were not independently rerun here: dependencies cannot be installed in this review environment and the Chromium executable is unavailable. The original final report is retained as author-provided evidence, not independently verified proof.

## Changes during this review
- ML package now declares NumPy and scikit-learn runtime dependencies.
- Backend CI and local quick start install the adjacent ML package.
- Render API build starts from the repository root to install both backend requirements and ML package; persistent database URL is explicitly required as a secret configuration value.
- README now describes release-candidate status. The original archive contains all 16 screenshot binaries; only text/source files are synchronized to this review branch.

## Outstanding release gates
- CI must run successfully against clean Node 22/Python 3.12 environments.
- Validate persistent PostgreSQL migrations, restricted demo account setup, exact frontend origin, and browser session/CSRF behavior across deployment domains. Do not weaken authentication to make a demo work.
- Confirm Raj's authorized Render workspace access; no deployment or paid services have been provisioned. Test only synthetic datasets and keep human-review labels.
- The original local commit history was not included in the ZIP; imported source is a new snapshot commit, not a reconstructed history. The starter main branch remains unchanged until review.
