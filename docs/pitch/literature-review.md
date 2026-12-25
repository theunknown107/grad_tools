# GradTools literature review

Compiled 2026-11-28. 18 papers, each DOI-checked against Crossref and each full text opened (see `verification-log.md`). BibTeX keys in `references.bib`. Findings are paraphrased from the text read. "Peer-reviewed" refers to the published venue; where the free copy is an author version, that is noted.

GradTools features referenced: **F1** result/grade-card import (OCR + parsing), **F2** SGPA/CGPA and attendance-eligibility calculators, **F3** timetable, **F4** notifications, **F5** local-first/offline store with optional sync, **F6** privacy/consent/data export, **F7** future AI study assistant, **F8** dashboards/at-risk indicators.

---

## Area 1. Local-first, offline sync, CRDTs

### 1.1 Local-first software: you own your data, in spite of the cloud
- **Key:** kleppmann2019localfirst. **Authors:** Martin Kleppmann, Adam Wiggins, Peter van Hardenberg, Mark McGranaghan. **Year/venue:** 2019, Onward! (ACM SIGPLAN), pp. 154-178. **DOI:** 10.1145/3359591.3359737. **Page:** https://dl.acm.org/doi/10.1145/3359591.3359737. **Free full text:** https://martin.kleppmann.com/papers/local-first.pdf (also https://www.inkandswitch.com/essay/local-first/). **Peer-reviewed:** yes.
- **Problem:** cloud apps give collaboration but take away ownership; old-style desktop apps give ownership but poor sync.
- **Method:** conceptual/essay. Defines seven ideals (speed, multi-device, offline, collaboration, longevity, privacy/security, user control), compares existing storage approaches (files, web apps, Firebase-style mobile apps), then examines CRDTs and their prototypes.
- **Sample/data:** none; qualitative comparison of existing apps and the authors' own prototypes.
- **Findings:** no existing approach meets all seven ideals; CRDTs look like a promising foundation because they are local by construction and merge without a central arbiter. The authors state that the tooling is still immature and not yet advisable to replace a proven product like Firebase in production.
- **Limitations:** no controlled evaluation; prototypes and opinion; tooling has moved on since 2019.
- **Relevance:** F5, F6. GradTools' local-first store with optional sync is exactly this pattern; the seven ideals give a ready checklist for the pitch.
- **Idea:** keep the on-device store as the source of truth; treat sync as a replaceable add-on; publish a "which of the seven ideals we meet" table and export-everything button (longevity/control).

### 1.2 A Conflict-Free Replicated JSON Datatype
- **Key:** kleppmann2017json. **Authors:** Martin Kleppmann, Alastair R. Beresford. **Year/venue:** 2017, IEEE Transactions on Parallel and Distributed Systems 28(10), 2733-2746. **DOI:** 10.1109/TPDS.2017.2697382. **Page:** https://doi.org/10.1109/TPDS.2017.2697382. **Free full text:** https://arxiv.org/pdf/1608.03960 (author version). **Peer-reviewed:** yes (arXiv copy read).
- **Problem:** what should happen when a nested JSON document is edited concurrently on several offline devices.
- **Method:** algorithm design with formal operational semantics and a convergence proof; merging done client-side without network ordering guarantees.
- **Sample/data:** none (formal work; the paper also describes edge cases such as concurrent move/delete).
- **Findings:** supports nested maps and lists with insert/delete/assign, preserves concurrent updates, and guarantees replicas converge; explicitly aimed at mobile devices with poor connectivity and end-to-end-encrypted messaging. The paper also shows cases where "keep all input" gives surprising results and defers schema support to future work.
- **Limitations:** no schema language or performance study in the paper; some operations (e.g. moving subtrees) are not covered.
- **Relevance:** F5. Marks, attendance logs and timetable edits are JSON-shaped records edited on one phone and later another device.
- **Idea:** pick conflict rules per field: attendance entries as an append-only set (add-wins), semester settings as last-writer-wins with timestamp, and test with two simulated devices going offline. Adopt an existing CRDT library rather than writing one.

## Area 2. Mobile and offline-first education

### 2.1 Hybrid online/offline mobile solutions for accessing OER in areas with poor internet connectivity
- **Key:** pugoy2016hybrid. **Authors:** Reinald Adrian D.L. Pugoy, Consuelo D.L. Habito, Roberto B. Figueroa. **Year/venue:** 2016, Asian Association of Open Universities Journal 11(2), 182-196. **DOI:** 10.1108/AAOUJ-09-2016-0030. **Page/full text:** https://www.emerald.com/insight/content/doi/10.1108/AAOUJ-09-2016-0030/full/html. **Peer-reviewed:** yes. (Full text read through a fetch tool on the publisher page.)
- **Problem:** learners with intermittent connectivity need open resources they can use offline.
- **Method:** built a WordPress OER repository plus two Android approaches that sync only new/changed content for offline viewing; compared them with System Usability Scale and extra questions, paired t-test.
- **Sample:** 139 students of an open-university faculty (Philippines).
- **Findings:** both solutions scored above the common SUS benchmark of 68 (about 73.2 and 71.7) with no significant difference between them; most respondents would recommend mobile OER access and said sync mattered because of unreliable connectivity.
- **Limitations:** single faculty, self-report only, text/images only, short exposure, no learning-outcome measure.
- **Relevance:** F3, F5. Supports "works offline, syncs when it can" as something students actually value.
- **Idea:** show a visible sync state and a "last updated" stamp; sync deltas only; include a short in-app usability question (SUS-style) in the pilot.

## Area 3. Student information systems and self-service

### 3.1 A framework for assessing student online registration in HEIs in South Africa
- **Key:** moshoeu2025registration. **Authors:** Hellen M. Moshoeu, Estelle Bruhns. **Year/venue:** 2025, South African Journal of Information Management 27(1), a2040. **DOI:** 10.4102/sajim.v27i1.2040. **Free full text:** https://sajim.co.za/index.php/sajim/article/download/2040/3448 (CC BY). **Peer-reviewed:** yes.
- **Problem:** how system, information and service quality shape satisfaction and use of ERP-based online registration.
- **Method:** quantitative questionnaire built on the DeLone and McLean IS Success Model; convenience sampling; descriptive and inferential statistics.
- **Sample:** 357 respondents from a population of 4,890 registered TVET college students.
- **Findings:** system quality and information quality raise satisfaction; information quality raises intention to use, and intention predicts actual use. Surprisingly, satisfaction did not predict actual use, and system/service quality did not affect intention.
- **Limitations:** convenience sample, one sector (TVET colleges), self-report, cross-sectional.
- **Relevance:** F1-F4. Information quality (correct, current data) is the main lever for adoption of an academic self-service tool.
- **Idea:** surface data provenance on every number ("from your uploaded card, parsed on date") and a one-tap correction path; track repeat use rather than satisfaction scores alone.

## Area 4. Learning analytics, dashboards and early warning

### 4.1 Recent advances in Predictive Learning Analytics: a decade systematic review (2012-2022)
- **Key:** sghir2023predictive. **Authors:** Nabila Sghir, Amina Adadi, Mohammed Lahmer. **Year/venue:** 2022 online / 2023 issue, Education and Information Technologies 28(7), 8299-8333. **DOI:** 10.1007/s10639-022-11536-0. **Free full text:** https://pmc.ncbi.nlm.nih.gov/articles/PMC9765383/. **Peer-reviewed:** yes.
- **Problem:** what is predicted, from which student data, and with which ML methods in higher education.
- **Method:** PRISMA-guided systematic review of 2012-2022 work; analysed predicted outcomes, features, data sources, preprocessing, models and metrics. (I did not record the exact article count.)
- **Findings:** the field centres on predicting academic performance (grades/GPA-type outcomes) and dropout, using institutional and LMS data with a mix of classical ML and deep models; the authors list gaps and future directions for the field.
- **Limitations:** review-level, so heterogeneous metrics make models hard to compare; limited to the databases and years searched.
- **Relevance:** F2, F8. Justifies a simple, explainable "projected SGPA/CGPA" rather than an opaque predictor.
- **Idea:** start with deterministic what-if calculators (marks needed to reach a target CGPA) and only add a statistical projection once there are labelled outcomes; show the inputs next to every projection.

### 4.2 Review of research on student-facing learning analytics dashboards and educational recommender systems
- **Key:** bodily2017review. **Authors:** Robert Bodily, Katrien Verbert. **Year/venue:** 2017, IEEE Transactions on Learning Technologies 10(4), 405-418. **DOI:** 10.1109/TLT.2017.2740172. **Free full text:** https://lirias.kuleuven.be/retrieve/d7259333-f65d-4cf0-a3d0-2ce46311d7a6 (accepted manuscript). **Peer-reviewed:** yes.
- **Problem:** what do systems that report analytics directly to students look like, how rigorously are they designed, and do they work.
- **Method:** literature review; 945 articles retrieved, 93 coded on functionality, data sources, design analysis, student perceptions and measured effects; 20% double-coded (86% agreement).
- **Findings:** only 6% of articles described a needs analysis and 15% justified which data they chose to show; evidence on effects on behaviour, achievement or skills is thin; the authors call for design-process research, usability tests and tracking of actual use.
- **Limitations:** no common vocabulary so some papers may be missed; coding subjectivity; covers only published systems.
- **Relevance:** F8 (attendance/CGPA dashboards).
- **Idea:** run a short needs interview with students before building dashboards; log which dashboard cards are opened (locally, opt-in) to see use before adding more.

## Area 5. AI in higher education and educational assistants

### 5.1 Systematic review of research on AI applications in higher education - where are the educators?
- **Key:** zawackirichter2019ai. **Authors:** Olaf Zawacki-Richter, Victoria I. Marin, Melissa Bond, Franziska Gouverneur. **Year/venue:** 2019, Int. J. of Educational Technology in Higher Education 16, article 39. **DOI:** 10.1186/s41239-019-0171-0. **Free full text:** https://educationaltechnologyjournal.springeropen.com/counter/pdf/10.1186/s41239-019-0171-0.pdf (CC BY). **Peer-reviewed:** yes.
- **Problem:** how is AI used in higher education and who is shaping it.
- **Method:** systematic review: 2,656 publications (2007-2018), 146 included.
- **Findings:** four application areas: profiling and prediction, assessment and evaluation, adaptive systems and personalisation, intelligent tutoring. Work is dominated by computer-science authors, mostly quantitative; critical reflection on risks and links to pedagogy are largely missing.
- **Limitations:** search-strategy bound; pre-LLM period; peer-reviewed journals only.
- **Relevance:** F7, F8. Places a study assistant and at-risk flags in the established taxonomy.
- **Idea:** involve a lecturer or student rep in assistant design reviews, and document pedagogical intent (study planning, not answer-giving).

### 5.2 ChatGPT for good? On opportunities and challenges of large language models for education
- **Key:** kasneci2023chatgpt. **Authors:** Enkelejda Kasneci et al. (22 authors). **Year/venue:** 2023, Learning and Individual Differences 103, 102274. **DOI:** 10.1016/j.lindif.2023.102274. **Free full text:** https://epub.ub.uni-muenchen.de/125071/1/ChatGPT_for_Good_v3.pdf (author version). **Peer-reviewed:** yes (position paper).
- **Problem:** what LLMs offer and risk for students and teachers.
- **Method:** position paper/structured argument; no empirical sample.
- **Findings:** benefits include content creation, engagement and personalisation; challenges include bias, the need for continuous human oversight, misuse, and lack of interpretability; users need competencies to understand limits and strategies for fact-checking.
- **Limitations:** opinion, written early in the LLM wave; no data.
- **Relevance:** F7.
- **Idea:** every assistant answer shows its sources and an "check this against your syllabus" nudge; keep the assistant optional and off by default.

### 5.3 Revolutionizing Undergraduate Learning: CourseGPT and Its Generative AI Advancements
- **Key:** nazar2024coursegpt. **Authors:** Ahmad M. Nazar, Mohamed Y. Selim, Ashraf Gaffar, Shakil Ahmed. **Year/venue:** 2024, arXiv:2407.18310 (v2). **DOI:** none verified. **Free full text:** https://arxiv.org/pdf/2407.18310. **Peer-reviewed:** **preprint, not peer-reviewed.**
- **Problem:** build a course-specific assistant grounded in instructor materials.
- **Method:** retrieval-augmented pipeline on open Mistral-family models; compared models on answer correctness, context recall and faithfulness; small user survey.
- **Sample:** one security course's slides and readings; survey of six people (former students and a teaching assistant).
- **Findings:** the largest model (Mixtral-8x7b) scored best, with 88.0% correctness; smaller models lagged; survey satisfaction was mixed-to-positive.
- **Limitations:** single course, six users, automated metrics, not peer-reviewed.
- **Relevance:** F7 (a "ask my syllabus/timetable" assistant).
- **Idea:** ground the assistant only on documents the student uploaded (syllabus, notes); evaluate faithfulness on a small hand-made question set before launch.

### 5.4 Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks
- **Key:** lewis2020rag. **Authors:** Patrick Lewis, Ethan Perez, Aleksandra Piktus, Fabio Petroni, Vladimir Karpukhin, Naman Goyal, Heinrich Kuttler, Mike Lewis, Wen-tau Yih, Tim Rocktaschel, Sebastian Riedel, Douwe Kiela. **Year/venue:** 2020, NeurIPS 33, pp. 9459-9474 (no DOI). **Page:** https://proceedings.neurips.cc/paper/2020/hash/6b493230205f780e1bc26945df7481e5-Abstract.html. **Free full text:** https://proceedings.neurips.cc/paper_files/paper/2020/file/6b493230205f780e1bc26945df7481e5-Paper.pdf. **Peer-reviewed:** yes.
- **Problem:** language models store facts opaquely, cannot cite sources and are hard to update.
- **Method:** combine a pretrained seq2seq generator with a dense retriever over an external index and fine-tune end to end; two formulations compared.
- **Sample/data:** Wikipedia index; open-domain QA, fact verification and generation benchmarks.
- **Findings:** RAG set strong results on open-domain QA, produced more factual and specific text than a parametric-only model, and allowed the knowledge index to be swapped without retraining.
- **Limitations:** general-knowledge corpus, not educational; the paper itself lists provenance and updating as only partly solved.
- **Relevance:** F7.
- **Idea:** index per-student documents locally and keep the index replaceable when a new semester's timetable arrives.

## Area 6. Hallucination and attribution

### 6.1 Survey of Hallucination in Natural Language Generation
- **Key:** ji2023hallucination. **Authors:** Ziwei Ji et al. (10 authors). **Year/venue:** 2023, ACM Computing Surveys 55(12), 1-38. **DOI:** 10.1145/3571730. **Free full text:** https://arxiv.org/pdf/2202.03629. **Peer-reviewed:** yes (arXiv copy read).
- **Problem:** generative models produce fluent text that is unfaithful to the source or not verifiable.
- **Method:** broad survey of metrics, mitigation methods and task-specific work (summarisation, dialogue, QA, data-to-text, translation, vision-language, LLMs).
- **Findings:** separates intrinsic (contradicts the source) from extrinsic (cannot be verified) hallucination; reviews metrics and mitigations; notes hallucination is not solved by scale alone.
- **Limitations:** a survey of a fast-moving field (cut-off 2022); metrics discussed are themselves imperfect.
- **Relevance:** F7 and any AI parsing of result cards (F1).
- **Idea:** for numeric facts (marks, credits) never let a model "fill in"; use it only to propose, then validate against the parsed table and arithmetic.

### 6.2 Measuring Attribution in Natural Language Generation Models
- **Key:** rashkin2023attribution. **Authors:** Hannah Rashkin, Vitaly Nikolaev, Matthew Lamm, Lora Aroyo, Michael Collins, Dipanjan Das, Slav Petrov, Gaurav Singh Tomar, Iulia Turc, David Reitter. **Year/venue:** 2023, Computational Linguistics 49(4), 777-840. **DOI:** 10.1162/coli_a_00486. **Free full text:** https://arxiv.org/pdf/2112.12870. **Peer-reviewed:** yes (arXiv v2 read).
- **Problem:** how to decide whether a generated statement is supported by an identified source.
- **Method:** defines "Attributable to Identified Sources" (AIS) with a two-stage human annotation protocol; applied to conversational QA, summarisation and table-to-text outputs.
- **Findings:** the protocol can be applied consistently; attribution scores differ across systems and tasks (for example extractive vs abstractive summaries), so fluency is no proxy for support.
- **Limitations:** human annotation is costly; some utterance types (e.g. questions) left to future work.
- **Relevance:** F7.
- **Idea:** adopt an AIS-style test in QA: each assistant sentence must link to a source span; unsupported sentences are suppressed.

## Area 7. Student data privacy and security

### 7.1 Investigating the dimensions of students' privacy concern in the collection, use and sharing of data for learning analytics
- **Key:** korir2023privacy. **Authors:** Maina Korir, Sharon Slade, Wayne Holmes, Yingfei Heliot, Bart Rienties. **Year/venue:** 2023, Computers in Human Behavior Reports 9, 100262. **DOI:** 10.1016/j.chbr.2022.100262. **Free full text:** https://discovery.ucl.ac.uk/10162083/1/1-s2.0-S2451958822000963-main.pdf. **Peer-reviewed:** yes.
- **Problem:** are students concerned about privacy in learning analytics, and does context matter.
- **Method:** lab session with vignettes comparing data use by a university and an e-commerce firm, plus questionnaire and follow-up interviews.
- **Sample:** 111 students; only four attended interviews.
- **Findings:** students were more comfortable with collection, use and sharing in the university than in the commercial context, and were most concerned about third-party sharing.
- **Limitations:** small, one institution, hypothetical vignettes, very small qualitative sample, scale needs further validation.
- **Relevance:** F6, F5.
- **Idea:** default to no third-party sharing, say so on the first screen, and make any analytics opt-in.

### 7.2 Privacy versus pedagogy: students' perceptions of using learning analytics in higher education
- **Key:** soffer2024privacy. **Authors:** Tal Soffer, Anat Cohen. **Year/venue:** 2024, Australasian Journal of Educational Technology 40(5). **DOI:** 10.14742/ajet.9130. **Free full text:** https://ajet.org.au/index.php/AJET/article/download/9130/2149/32939. **Peer-reviewed:** yes.
- **Problem:** how much privacy will students trade for pedagogical benefit.
- **Method:** online questionnaire with a model of five groups of variables (demographics, perceptions, feelings, behaviour, awareness).
- **Sample:** 1,014 students (Israel).
- **Findings:** students care about privacy yet are largely unaware of data-protection rules; they will trade privacy for pedagogical benefit and trust their institution, but want transparency. Predictors included age, sense of security in the institution, behaviour, concern about misuse and how the institution manages personal information.
- **Limitations:** self-reported intentions, one country, online-learning context.
- **Relevance:** F6, F4.
- **Idea:** "what we store and why" panel in plain language; consent per feature (notifications, sync, AI) instead of one blanket consent.

## Area 8. OCR and document intelligence

### 8.1 Handwritten OCR: a comprehensive systematic literature review
- **Key:** memon2020handwritten. **Authors:** Jamshed Memon, Maira Sami, Rizwan Ahmed Khan, Mueen Uddin. **Year/venue:** 2020, IEEE Access 8, 142642-142668. **DOI:** 10.1109/ACCESS.2020.3012542. **Free full text:** https://arxiv.org/pdf/2001.00139 (also gold OA at IEEE). **Peer-reviewed:** yes.
- **Problem:** state of handwritten OCR, datasets and open gaps.
- **Method:** systematic literature review following a pre-defined protocol; 954 records screened, 142 articles included (2000-2018).
- **Findings:** work is spread across feature-extraction/classification approaches and per-language datasets; many languages and scripts lack data; the authors identify directions for further work.
- **Limitations:** ends in 2018, before modern transformer OCR; review of methods rather than a benchmark.
- **Relevance:** F1.
- **Idea:** assume printed result cards are the primary case and treat handwriting as out of scope; always show a review screen where students correct recognised values.

### 8.2 LayoutLM: pre-training of text and layout for document image understanding
- **Key:** xu2020layoutlm. **Authors:** Yiheng Xu, Minghao Li, Lei Cui, Shaohan Huang, Furu Wei, Ming Zhou. **Year/venue:** 2020, ACM SIGKDD (KDD '20), pp. 1192-1200. **DOI:** 10.1145/3394486.3403172. **Free full text:** https://arxiv.org/pdf/1912.13318 (author version). **Peer-reviewed:** yes.
- **Problem:** text-only pretraining ignores layout, which is essential for forms and tables.
- **Method:** pretrain a transformer jointly on word text and 2-D position (and optionally image features) over millions of scanned pages; fine-tune on form, receipt and page-classification tasks.
- **Sample/data:** large unlabeled scanned-document corpus; FUNSD (forms), SROIE (receipts), RVL-CDIP (classification).
- **Findings:** new best results at the time, e.g. form understanding rising from 70.72 to 79.27 and receipt understanding from 94.02 to 95.24 (as reported).
- **Limitations:** trained on English business-type documents; needs good OCR upstream; large models are heavy for on-device use.
- **Relevance:** F1. Grade cards are tables where position (row/column) carries meaning.
- **Idea:** keep GradTools' rule-based table parser on device, and make column/row geometry first-class features; evaluate any layout model on a small private set of anonymised cards before adopting.

## Area 9. Responsible educational AI

### 9.1 Ethics of AI in Education: towards a community-wide framework
- **Key:** holmes2022ethics. **Authors:** Wayne Holmes, Kaska Porayska-Pomsta, Ken Holstein, Emma Sutherland, Toby Baker, Simon Buckingham Shum, Olga C. Santos, Mercedes T. Rodrigo, Mutlu Cukurova, Ig Ibert Bittencourt, Kenneth R. Koedinger. **Year/venue:** 2022, Int. J. of AI in Education 32(3), 504-526. **DOI:** 10.1007/s40593-021-00239-1. **Free full text:** https://link.springer.com/content/pdf/10.1007/s40593-021-00239-1.pdf. **Peer-reviewed:** yes.
- **Problem:** AIED researchers are rarely trained in ethics; issues such as fairness, agency and consent need explicit treatment.
- **Method:** survey of 60 invited leaders in the community; the paper reports and discusses the 17 responses.
- **Findings:** most researchers lack ethics training; the authors argue for a multidisciplinary framework and robust guidelines, and distinguish "doing ethical things" from "doing things ethically".
- **Limitations:** 17 respondents, invited expert sample, no empirical test of a framework.
- **Relevance:** F7, F8.
- **Idea:** write a one-page ethics note per AI feature (purpose, data, failure modes, human override) and keep it in the repo.

### 9.2 Ethical principles for artificial intelligence in education
- **Key:** nguyen2023ethical. **Authors:** Andy Nguyen, Ha Ngan Ngo, Yvonne Hong, Belle Dang, Bich-Phuong Thi Nguyen. **Year/venue:** 2023 (online 2022), Education and Information Technologies 28(4), 4221-4241. **DOI:** 10.1007/s10639-022-11316-w. **Free full text:** https://link.springer.com/content/pdf/10.1007/s10639-022-11316-w.pdf (CC BY). **Peer-reviewed:** yes.
- **Problem:** is there a consensus on ethical principles for educational AI.
- **Method:** thematic analysis of policies and guidelines issued by international organisations.
- **Findings:** derives a set of principles that includes governance and stewardship, transparency, accountability, privacy, security and safety, and inclusiveness, with implications for students, teachers, developers and policymakers.
- **Limitations:** based on policy documents rather than practice; principles are high-level.
- **Relevance:** F6, F7.
- **Idea:** map each principle to a shipped control (e.g. privacy to local storage, transparency to source citations, accountability to an audit log of AI suggestions).

---

## Synthesis by area

- **Local-first/CRDT (2 papers):** the literature supports GradTools' architecture: on-device source of truth, optional sync, per-field merge rules. Gaps: no education-specific local-first evidence, and library maturity is the main risk.
- **Mobile/offline (1):** only one student-facing study that is OA and verified; it shows offline sync matters to learners with weak connectivity, but small and self-reported. This area is thin and is a stated gap.
- **Student information systems (1):** adoption depends on information quality and system quality; satisfaction is a weak predictor of continued use.
- **Learning analytics/dashboards (2):** prediction is dominated by grades and dropout; student-facing dashboards are under-evaluated and seldom start from a needs analysis.
- **AI in HE and assistants (4):** use is expanding with little critical reflection; grounded (retrieval-based) assistants outperform ungrounded ones in the small evidence available, and all authors stress human oversight.
- **Hallucination/attribution (2):** faithfulness and verifiability need explicit measurement; fluency is not evidence.
- **Privacy (2):** students trust their institution more than companies, want transparency, and are poorly informed; trust is conditional.
- **OCR/document AI (2):** handwriting is a hard open problem; layout-aware models help on forms, but a review-and-correct step remains necessary.
- **Responsible AI (2):** convergent principles (transparency, privacy, accountability, inclusiveness); few concrete implementation patterns.

## Paper to GradTools feature map

| Paper | F1 import/OCR | F2 SGPA/CGPA, attendance | F3 timetable | F4 notifications | F5 local-first/sync | F6 privacy | F7 AI assistant | F8 dashboards |
|---|---|---|---|---|---|---|---|---|
| Kleppmann 2019 (local-first) | | | | | X | X | | |
| Kleppmann & Beresford 2017 (CRDT) | | | | | X | | | |
| Pugoy 2016 (offline OER) | | | X | | X | | | |
| Moshoeu 2025 (online registration) | X | X | X | X | | | | |
| Sghir 2023 (predictive LA) | | X | | | | | | X |
| Bodily & Verbert 2017 (dashboards) | | | | | | | | X |
| Zawacki-Richter 2019 (AI in HE) | | | | | | | X | X |
| Kasneci 2023 (LLMs in education) | | | | | | | X | |
| Nazar 2024 (CourseGPT, preprint) | | | | | | | X | |
| Lewis 2020 (RAG) | | | | | | | X | |
| Ji 2023 (hallucination) | X | | | | | | X | |
| Rashkin 2023 (attribution) | | | | | | | X | |
| Korir 2023 (privacy concern) | | | | | X | X | | |
| Soffer & Cohen 2024 (privacy vs pedagogy) | | | | X | | X | | |
| Memon 2020 (handwritten OCR) | X | | | | | | | |
| Xu 2020 (LayoutLM) | X | | | | | | | |
| Holmes 2022 (AIED ethics) | | | | | | | X | X |
| Nguyen 2023 (ethical principles) | | | | | | X | X | |

## Gaps worth stating honestly

- No verified study here evaluates grade-card import or attendance-eligibility tools; the pitch should present GradTools' recognition accuracy as its own measured result, not as literature-backed.
- Evidence for AI study assistants is mostly position papers and small pilots (one is a preprint).
- Several relevant papers (e.g. on early-warning systems and dashboards) could not be read in full and were excluded; see `verification-log.md`.
