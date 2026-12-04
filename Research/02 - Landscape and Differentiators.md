# 02 - Landscape and Differentiators

Researched 4 Dec 2026.

## Existing tools: what they do, and what they lack for a live, visual, no-install demo

| Tool | What it does | Gap we exploit |
|---|---|---|
| **DoWhy / PyWhy (incl. DoWhy-GCM)** | Python library for end-to-end effect estimation: model, identify, estimate, refute. Its GCM module adds anomaly attribution and root-cause analysis over a graph you supply. [1][2] | Python notebooks only. You must supply the graph. It has no live simulator, no experiment loop and no UI. |
| **causal-learn (PyWhy)** | Python library of discovery algorithms (PC, FCI, GES, LiNGAM, Granger, …). [3] | Discovery only. No effect simulation, no interventions, no visuals beyond static plots. |
| **Tigramite** | The reference PCMCI implementation for time-series causal discovery. It now includes a causal-effects class. [4] | Python, batch processing, plots for papers. No closed loop (detect, intervene, recommend). |
| **CausalNex (McKinsey/QuantumBlack)** | Bayesian-network what-if analysis using NOTEARS. Reached end of life on 24 Jun 2026; the repo was archived on 1 Nov 2026. [5] | Discontinued. This leaves room for a maintained what-if tool. |
| **causaLens decisionOS** | Commercial enterprise causal-AI platform, now positioned as an agent platform. [6] | Closed, sales-led, no public instant demo. You cannot see ground-truth accuracy. |
| **Dynatrace Davis** | Root-cause analysis for IT observability. It walks a known service-topology graph and groups alerts by shared cause. [7] | The "causality" is a topology the vendor already knows, not one learned from data. Software services only; no what-if or minimal fix. |
| **AWS Lookout for Equipment** | Was AWS's ML anomaly detection for industrial equipment. Discontinued 7 Oct 2026; AWS now points users to IoT SiteWise. [8] | It was anomaly scoring only, with sensor ranking but no causal model. The service is gone. |
| **Azure AI Anomaly Detector / Metrics Advisor** | Multivariate anomaly detection, retired 1 Oct 2026. [9] | Correlation-based, so it cannot answer "what if we change X?". Retired. |
| **DAGitty** | Browser tool for drawing DAGs and computing adjustment sets. [10] | You draw the graph by hand. No learning from data, no simulation. |

**Takeaway:**
- Discovery, estimation and RCA exist as separate Python libraries or closed enterprise products.
- Two industrial anomaly services, from AWS and Azure, were retired in 2026.
- We found nothing that combines all of the following in one zero-install browser page:
  - learns a graph from streaming data,
  - runs its own experiments to fix the graph,
  - scores itself against ground truth,
  - recommends a minimal fix.

This is a desk-research claim, so phrase it carefully in the pitch.

## What hackathon judges reward

- **Common rubric themes:** technical complexity, originality, practicality (does it work?), UX, and "wow" [11][12]. Weights vary by event. One published example is 40% technical, 30% idea, 20% design, 10% wow [13].
- **MLH guidance:** judges stack-rank their top 3 teams, and experts judge each category [14]. A clear, memorable top-3 moment matters more than breadth.
- **A judge's write-up after a year of judging [15]:**
  - A live end-to-end demo beats slides.
  - State in your first sentence what the project does and who it is for.
  - Narrow scope done well beats a sprawling platform.
  - Naming a known weakness raises credibility.
  - Pick a one-line identity.
  - Polish beyond legibility and choice of tech stack barely matter.
  - Record a backup video.
- **For an AI challenge specifically:** being able to *verify* the AI's claims (accuracy against ground truth, confirmation by intervention) is our strongest answer to "isn't this just correlation / an LLM wrapper?". This is our inference, not a cited finding.

## Differentiators, ranked by impact per hour

1. **"Correlation lies" split view (about 1 h).** Show two side-by-side rankings of suspects: by correlation with failure, where the decoy sensor ranks #1, and by causal effect, where the decoy drops to about 0. A button runs do(sensor) live, and failure does not move. This shows the core concept in about 10 seconds.
2. **Self-scoring scoreboard (about 1 h).** Show SHD, edge precision/recall and orientation accuracy against the hidden ground truth, before and after the experiment agent runs. Add a "Reveal true graph" toggle. The before-to-after numbers are our headline metric.
3. **Predicted vs actual check for the recommendation (about 1.5 h).** Draw the twin's forecast of the minimal intervention as a ghost line. Then apply the same intervention to the real simulator and overlay the outcome, reporting the error. This closes the loop: we do not just predict, we check.
4. **Experiment-agent log with reasons (about 1 h).** Each step shows "Intervened on X because it resolves 3 undirected edges → result p=0.002 → edge confirmed/refuted", with edges animating to green (confirmed) or red (refuted). This makes the "active" part of active discovery visible.
5. **Shareable seeded scenario links (about 0.5 h).** Encode the seed, scenario and parameters in the URL hash, so judges can reproduce the exact demo on their own laptop with nothing to install. Put no personal data in the URL.
6. **Cost-aware minimal fix (about 1 h).** Give each actionable variable a cost per unit and safe bounds. Return the cheapest set of one or two interventions that prevents failure, plus a small Pareto list (cost vs risk reduction).
7. **Drift / continuous update (about 2 h).** Mid-demo, inject a mechanism change, such as bearing wear creating a new edge. A sliding-window re-fit shows the edge appearing with a "changed" badge. This addresses the brief's requirement to keep updating "continuously".
8. **CSV import with an event column (about 2 h, do last).** Events become 0/1 series; same pipeline, which shows the engine isn't hard-coded to our simulator.

**Cut if short on time:** the LLM copilot. Templated explanation cards generated from the engine's numbers already cover the "explanation layer", with no API key or latency risk.

## Sources
1. DoWhy (GitHub): https://github.com/py-why/dowhy
2. DoWhy anomaly attribution: https://py-why.github.io/dowhy/main/user_guide/causal_tasks/root_causing_and_explaining/anomaly_attribution.html ; DoWhy-GCM, JMLR: https://www.jmlr.org/beta/papers/v25/22-1258.html
3. causal-learn, JMLR 2024: https://jmlr.org/papers/v25/23-0970.html
4. Tigramite: https://github.com/jakobrunge/tigramite
5. CausalNex end of life notice: https://github.com/mckinsey/causalnex
6. causaLens decisionOS launch: https://www.businesswire.com/news/home/20230124005030/en
7. Dynatrace causal AI RCA docs: https://docs.dynatrace.com/docs/shortlink/next-gen-ai-analytics
8. AWS: Lookout for Equipment discontinuation: https://aws.amazon.com/blogs/machine-learning/preserve-access-and-explore-alternatives-for-amazon-lookout-for-equipment/
9. Azure Anomaly Detector retirement: https://azure.microsoft.com/updates/ai-services-anomaly-detector-will-be-retired-on-1-october-2026
10. DAGitty manual: https://arxiv.org/abs/1508.04633
11. Devfolio judging guide: https://guide.devfolio.co/docs/guide/participating-in-hackathons/judging-1
12. Okta hackathon criteria thread: https://devforum.okta.com/t/what-are-the-judging-criteria-for-the-hackathon/15842
13. Global Travel Hackathon criteria: https://github.com/Global-Travel-Hackathon/Evaluation-Criteria
14. MLH Organizer Guide, judging plan: https://guide.mlh.com/general-information/judging-and-submissions/judging-plan
15. Kurbaitaev, "What judges actually score": https://dev.to/kurbaitaev/what-judges-actually-score-notes-from-a-year-of-hackathon-judging-3p4l
