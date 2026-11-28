# Verification log (2026-11-28)

Method: DOI metadata (title, authors, year, venue, volume/pages) checked against the Crossref API; OA status/locations cross-checked with OpenAlex; each free full-text URL downloaded and the body text checked (PDF text extracted, or HTML stripped) for the paper's own content, not just an abstract page. Where a publisher blocks automated access, only the repository copy was used. Where the free copy is an author version, that is stated.

| # | Paper (short) | DOI checked | Full text loaded | Version read |
|---|---|---|---|---|
| 1 | Kleppmann et al., Local-first software (2019) | Y | Y (14k words) | author PDF + Ink & Switch essay |
| 2 | Kleppmann & Beresford, CRDT JSON (2017) | Y | Y | arXiv v3 author version |
| 3 | Sghir et al., Predictive LA review (2022/23) | Y | Y (PMC, ~14k words) | published (PMC). Springer page itself is abstract-only without access |
| 4 | Bodily & Verbert, student-facing dashboards (2017) | Y | Y | accepted manuscript (KU Leuven Lirias) |
| 5 | Zawacki-Richter et al., AI in HE (2019) | Y | Y | published PDF, CC BY |
| 6 | Kasneci et al., ChatGPT for good? (2023) | Y | Y | author (submitted) version, LMU repository; publisher page returned 403 |
| 7 | Nazar et al., CourseGPT (2024) | N (no DOI; arXiv header checked) | Y | arXiv v2; preprint |
| 8 | Lewis et al., RAG (NeurIPS 2020) | N (no DOI; NeurIPS page metadata checked: title, authors, vol 33, pp 9459-9474) | Y | arXiv v4 text |
| 9 | Ji et al., Hallucination survey (2023) | Y | Y | arXiv author version |
| 10 | Rashkin et al., Attribution (2023) | Y | Y | arXiv v2 (2022) text; journal version not opened (MIT page not fetched) |
| 11 | Korir et al., student privacy concern (2023) | Y | Y | published PDF via UCL Discovery |
| 12 | Soffer & Cohen, privacy vs pedagogy (2024) | Y | Y | published PDF |
| 13 | Memon et al., Handwritten OCR SLR (2020) | Y | Y | arXiv 2001.00139 copy; IEEE page returned 418/403 to scripts |
| 14 | Xu et al., LayoutLM (2020) | Y | Y | arXiv v5 author version |
| 15 | Holmes et al., Ethics of AIED (2022) | Y | Y | published PDF |
| 16 | Nguyen et al., Ethical principles AIED (2022/23) | Y | Y | published PDF, CC BY |
| 17 | Moshoeu & Bruhns, online registration (2025) | Y | Y | published PDF, CC BY |
| 18 | Pugoy et al., hybrid online/offline OER (2016) | Y | Y (read via web-fetch tool on publisher page; content summarised from it) | published HTML; journal is OA per OpenAlex |

## Candidates excluded (failed verification or no verifiable free full text)

- Schwendimann et al., "Perceiving Learning at a Glance" (IEEE TLT 2017, 10.1109/TLT.2016.2599522): DOI valid; green copies exist (EPFL, HAL) but both blocked automated access, so the text could not be read. Excluded.
- Liz-Dominguez et al., early warning systems review (Applied Sciences 2019, 10.3390/app9245569): DOI valid, gold OA, but MDPI and core.ac.uk returned 403 to every attempt. Not read, excluded.
- Viberg et al., LA in higher education (CHB 2018): DOI valid, OpenAlex lists hybrid OA, publisher returned 403. Excluded.
- Slade & Prinsloo, ethical issues in LA (2013): repository copy (ORO) returned 403. Excluded.
- Drachsler & Greller, DELICATE (LAK 2016): repository link 404/unreachable. Excluded.
- Kuadey et al., SMIS user experience (Adv. HCI 2024, 10.1155/2024/8450204): gold OA per OpenAlex but Hindawi/Wiley returned 403. Excluded.
- Daim et al., SIMS adoption (Technology in Society 2024): closed access (OpenAlex), no OA copy. Excluded.
- Liu et al., Teaching CS50 with AI (SIGCSE 2024, 10.1145/3626252.3630938): DOI valid, but closed access. Excluded.
- Majchrzak et al., Progressive Web Apps (HICSS 2018, 10.24251/HICSS.2018.718): DOI valid; the repository URL tried returned only a landing page (no paper text). Excluded.
- Herodotou et al. predictive LA (BJET 2019): figshare copy not retrievable. Excluded.
- arXiv items seen only in search snippets (RAG course assistants with 2026 identifiers) were not fetched or verified and are not used.

## Caveats

- "Peer-reviewed: yes" for papers where only the author/arXiv version was read means the published version is peer-reviewed; wording may differ from the version read.
- Findings in the review are paraphrased from the text actually read; counts quoted (e.g. 93 articles, 146 articles, 1,014 students) were checked in the text. Where a number was not located in the text, none is given.
- Pugoy et al. was read through a fetch tool summarising the publisher page, not a local download.
