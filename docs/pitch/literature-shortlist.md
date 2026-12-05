# Literature shortlist

The five papers from the [literature review](literature-review.md) that bear
most directly on GradTools' design. Each was verified against Crossref (or the
publisher's page where there is no DOI) and read in full; see the
[verification log](literature-verification-log.md). BibTeX: [references.bib](references.bib).

| Paper | What it gives GradTools |
| --- | --- |
| Kleppmann, Wiggins, van Hardenberg, McGranaghan. *Local-first software: you own your data, in spite of the cloud.* Onward! 2019. doi:10.1145/3359591.3359737 | The local-first architecture GradTools follows, and seven ideals usable as a design checklist |
| Kleppmann, Beresford. *A Conflict-Free Replicated JSON Datatype.* IEEE TPDS 2017. doi:10.1109/TPDS.2017.2697382 | A basis for merging JSON-shaped records across devices with poor connectivity, relevant to sync conflicts |
| Rashkin et al. *Measuring Attribution in Natural Language Generation Models.* Computational Linguistics 2023. doi:10.1162/coli_a_00486 | A testable standard for any AI-produced statement: it must be traceable to an identified source. Matches the clause-cited output of the rules engine |
| Soffer, Cohen. *Privacy versus pedagogy: students' perceptions of using learning analytics in higher education.* AJET 2024. doi:10.14742/ajet.9130 | A survey of 1,014 students: they accept data use for clear benefits but want transparency. Supports per-feature consent, as with "Read with AI" |
| Memon et al. *Handwritten Optical Character Recognition (OCR): A Comprehensive Systematic Literature Review (SLR).* IEEE Access 2020. doi:10.1109/ACCESS.2020.3012542 | Grounds the on-device OCR approach and its limits; read with LayoutLM (doi:10.1145/3394486.3403172) for layout-aware table reading |

**Gap.** No verified study evaluates grade-card import or attendance-eligibility
tools. GradTools' recognition figures must be presented as its own measurements
([validation metrics](validation-metrics.md)), not as findings from the
literature.
