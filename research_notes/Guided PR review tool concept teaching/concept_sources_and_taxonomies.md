# Concept sources, taxonomies and license terms for short concept cards

All license facts were read on 2026-12-22. "Read" means the license file or terms page was opened with a fetch tool (several answers came through the tool's text extraction, so re-open the file before copying any text). "Not found" means no license terms were located. None of this is legal advice.

## Catalogs of patterns and practices: scope, organization, license, reuse

### Takeaway
A small set is clearly adaptable under attribution only (CC BY / MIT / CC0). Several of the best-known sources are link-and-short-quote only (SRE books, Software Engineering at Google, microservices.io, AWS Builders' Library, Fowler, SWEBOK, roadmap.sh).

### Cited Findings

Table A: adaptable with attribution (no share-alike, no NC)

| Source | Scope and organization | License (status) | Maintained | Early-career fit (my judgment) |
|---|---|---|---|---|
| [The Twelve-Factor App](https://github.com/twelve-factor/twelve-factor) | 12 app/deploy practices; `content/` folder | CC BY 4.0 ([read](https://raw.githubusercontent.com/twelve-factor/twelve-factor/main/LICENSE)) | Update in progress on `next` branch | High |
| [CNCF Cloud Native Glossary](https://github.com/cncf/glossary) | Cloud-native terms in plain language; entries under `content/`, translations | Docs CC BY 4.0, code Apache-2.0 (read on repo page) | Active | High |
| [Google Cloud Well-Architected Framework](https://docs.cloud.google.com/architecture/framework/reliability) | 6 pillars, then principles; reliability page last reviewed 2026-10-27 | Page CC BY 4.0, code Apache 2.0, "except as otherwise noted" (read page footer) | Active | Medium |
| [Google AIPs](https://google.aip.dev/180) (AIP-180 backward compatibility) | Numbered API design rules | CC BY 4.0, code Apache 2.0 (read page footer) | Active | Medium; AIP-180 maps directly to "backward compatible API changes" |
| [DORA capabilities](https://dora.dev/capabilities/) | 34 capabilities | CC BY 4.0 "unless otherwise specified" (read footer) | Active | Medium (team practices more than code) |
| [Google eng-practices](https://github.com/google/eng-practices) | Code review guide (reviewer and author) | CC BY 3.0 ([read](https://raw.githubusercontent.com/google/eng-practices/master/LICENSE)) | Archive/activity status not checked | High |
| [C4 model](https://c4model.com/) | Diagram levels | CC BY 4.0 (read footer) | Active | High |
| [system-design-primer](https://github.com/donnemartin/system-design-primer) | Topic index with trade-offs, plus Anki decks | CC BY 4.0 (read [LICENSE.txt](https://raw.githubusercontent.com/donnemartin/system-design-primer/master/LICENSE.txt), copyright 2017) | Last commit date not checked | High, but interview-oriented |
| [Kubernetes docs](https://github.com/kubernetes/website) | Infrastructure concepts | CC BY 4.0 ([read](https://raw.githubusercontent.com/kubernetes/website/main/LICENSE)) | Active (assumed, not checked) | Medium |
| [Nygard ADR post](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) (2011, older) | ADR form | CC0 1.0 (read) | Static | High |
| [MADR](https://github.com/adr/madr) | ADR template | "MIT OR CC0-1.0" ([read](https://raw.githubusercontent.com/adr/madr/develop/LICENSE)) | Not checked | High |

Table B: share-alike (adaptations must stay under the same license)

| Source | Scope and organization | License (status) | Maintained | Fit |
|---|---|---|---|---|
| [OWASP Cheat Sheet Series](https://github.com/OWASP/CheatSheetSeries/tree/master/cheatsheets) | 100+ security topics, one `*_Cheat_Sheet.md` each | CC BY-SA 4.0 ([read](https://raw.githubusercontent.com/OWASP/CheatSheetSeries/master/LICENSE.md)) | Active | Medium-high |
| [OWASP ASVS](https://github.com/OWASP/ASVS) | Numbered requirements `chapter.section.requirement`; 5.0.0 (May 2025) also as CSV | CC BY-SA 4.0 ([read](https://raw.githubusercontent.com/OWASP/ASVS/master/LICENSE.md)) | Active, 5.0.1 planned | Low-medium (a checklist) |
| [arc42](https://arc42.org/license) | Architecture documentation template | CC BY-SA 4.0 (read license page) | Active (assumed) | Medium |
| [AWS documentation on docs.aws.amazon.com](https://aws.amazon.com/terms/) (includes Well-Architected pages there) | Pillars, questions, best practices | Docs "CC-BY-SA-4.0", code MIT-0, per Site Terms dated 2025-06-04 (read) | Active | Medium |
| [MDN](https://developer.mozilla.org/en-US/docs/MDN/Writing_guidelines/Attrib_copyright_license) | Web platform reference | Prose CC BY-SA 2.5 or later; code CC0 (after 2010-08-20) or MIT (before) (read) | Active | High for web topics |
| [Diátaxis](https://github.com/evildmp/diataxis-documentation-framework) | Documentation forms (tutorial, how-to, reference, explanation) | CC BY-SA 4.0 (read repo page) | Not checked | Useful for card authoring rules |

Table C: non-commercial / no-derivatives, custom, or all rights reserved (link and short quote only)

| Source | Scope and organization | Terms (status) | Maintained / notes | Fit |
|---|---|---|---|---|
| [SRE Book](https://sre.google/sre-book/table-of-contents/) (2017, older) | 34 chapters in 5 parts | CC BY-NC-ND 4.0 (read footer) | Static | Medium |
| [SRE Workbook](https://sre.google/workbook/table-of-contents/) (2018, older) | 21 chapters, 3 parts | CC BY-NC-ND 4.0 (read footer) | Static | Medium |
| [Software Engineering at Google](https://abseil.io/resources/swe-book) | Book | CC BY-NC-ND 4.0 (read) | Static | Medium |
| [Azure Cloud Design Patterns](https://learn.microsoft.com/en-us/azure/architecture/patterns/) | About 45 patterns, A-Z table tagged by Well-Architected pillar; page updated 2026-11-24 | Learn [Terms of Use](https://learn.microsoft.com/en-us/legal/termsofuse) (updated 2025-05-12): personal and non-commercial use unless otherwise specified; explicit license terms control where they exist. See gap on repo license | Active | High |
| [AWS Builders' Library](https://builder.aws.com/learn/topics/builders-library) | About 30 long articles; moved (301) from aws.amazon.com/builders-library to AWS Builder Center | [Builder Terms](https://builder.aws.com/terms) (2025-07-09): no copying or derivatives of content without authorization; article footer "All rights reserved" | Listed in 2026 | Medium (advanced) |
| [microservices.io](https://microservices.io/patterns/index.html) | About 50 patterns grouped under question-style categories | "Copyright 2026 Chris Richardson, All rights reserved" (read footer) | Active | Medium |
| [martinfowler.com](https://martinfowler.com/faq.html) (bliki, [Parallel Change](https://martinfowler.com/bliki/ParallelChange.html), EAA catalog) | Articles and catalogs | No formal license. FAQ: no republishing of articles; linking free; illustrations reusable with attribution | Active | High |
| [refactoring.com catalog](https://refactoring.com/catalog/) | 66 refactorings, A-Z with tags | "(c) Martin Fowler" (read page) | Maintenance not checked | Medium |
| [refactoring.guru](https://refactoring.guru/content-usage-policy) | Design patterns and refactorings | Custom: cite non-substantial portions with link; max 10 illustrations total | Not checked | High |
| [roadmap.sh repo](https://github.com/kamranahmedse/developer-roadmap/blob/master/license) | Role/skill roadmaps; one Markdown file per topic `roadmaps/<slug>/content/<topic>@<id>.md` | Custom, personal use only; publishing content not allowed; links allowed; copyright 2017-present | Active | High as a link target |
| [SWEBOK v4](https://mycourses.aalto.fi/pluginfile.php/2367766/mod_resource/content/3/swebok-v4.pdf) (2024; [v4.0a is newest](https://www.computer.org/education/bodies-of-knowledge/software-engineering/v4)) | 18 knowledge areas with numbered topics | Copyright IEEE 2014-2024; educational or personal non-profit copying only; commercial reuse or new collective works need permission (read front matter of v4.0, university-hosted copy) | v4.0a; its own notice not read | Low |
| [CWE](https://cwe.mitre.org/about/termsofuse.html) | Weakness taxonomy; [XML, CSV, XSD downloads](https://cwe.mitre.org/data/downloads.html) | Custom MITRE terms: royalty-free for research, development and commercial use if MITRE copyright notice and license are reproduced. This is permissive, listed here only because it is custom | Page updated 2026-12-14, list version shown as 5.1 | Low-medium; good IDs to link |
| Release It! (2nd ed. 2018, older) | Stability antipatterns and patterns chapters | Book; license page not found, treat as proprietary ([O'Reilly listing](https://www.oreilly.com/library/view/-/9781680504552/)) | Static | Medium |

Table D: split license
- [Enterprise Integration Patterns](https://www.enterpriseintegrationpatterns.com/patterns/messaging/) (2003 book, older): 65 patterns in six messaging groups. The page says pattern **name, icon, problem and solution statements, and sketches** are under the Creative Commons Attribution license (no version stated on the text read). The page footer and the rest of the content are "All rights reserved". Includes Idempotent Receiver, Competing Consumers, Dead Letter Channel.

Other useful facts
- The Azure pattern page shape is: one-line intent, Context and problem, Solution, Issues and considerations, When to use this pattern (including when not), Workload design, Example. The Retry page puts idempotency under considerations. — [Retry pattern](https://learn.microsoft.com/en-us/azure/architecture/patterns/retry) (updated 2026-11-24)
- Microsoft is retiring most public product-documentation repos on GitHub by end of December 2026; retired repos become invisible. Open-source-project repos are expected to stay. The post names no repos. — [Microsoft Learn blog, 2026-09-23](https://techcommunity.microsoft.com/blog/skills-hub-blog/changes-to-microsoft-learn%E2%80%99s-public-documentation-repositories/4554909)
- `github.com/MicrosoftDocs/architecture-center` returned 404 on 2026-12-22. A third-party [Gitee mirror](https://gitee.com/mirrors_MicrosoftDocs/architecture-center) shows a README declaring CC BY 4.0 for docs and MIT for code.
- Fowler Parallel Change (Danilo Sato, 2014, older) defines expand, migrate, contract. — [Parallel Change](https://martinfowler.com/bliki/ParallelChange.html)

### Inferences
- A card set can be written from scratch with "read more" links to any of these. Ideas and pattern names are generally not what a license protects; copied expression is. This is a general copyright principle, not something verified for this project.
- Suggested primary link per first concept: idempotency (Azure Retry / Idempotent Consumer; EIP Idempotent Receiver), retries with backoff (Azure Retry; AWS Builders' Library, link only), expand-and-contract (Fowler Parallel Change, link only), backward compatible API (AIP-180), least privilege (OWASP cheat sheets; CWE ID), cache invalidation (Azure Cache-Aside; system-design-primer).
- Because Azure's repo seems gone and the Builders' Library has moved, the card schema should store `source_url`, `accessed` date and `license` per source, and CI should check links.

### Gaps
- Whether `architecture-center` was retired or only unreachable is not confirmed; treat Azure text as link-only until a license is visible on an official page.
- AWS Well-Architected PDFs reportedly carry "All rights reserved" (search snippet only), which may conflict with the CC BY-SA line in the Site Terms.
- Not opened: PoEAA catalog page, Patterns of Distributed Systems, patterns.dev (DNS failure), web.dev.
- SWEBOK knowledge-area names were not transcribed.

## Which sources have well-structured or machine-readable lists

### Takeaway
The best indexable inputs are ASVS (CSV), CWE (XML/CSV), OWASP Cheat Sheets (one file per topic), CNCF glossary, Exercism concepts and roadmap.sh (the last is not reusable).

### Cited Findings
- ASVS 5.0.0 ships a CSV; identifiers may change between versions, so cite as `v5.0.0-1.2.5`. — [OWASP/ASVS](https://github.com/OWASP/ASVS)
- CWE offers XML, XSD and CSV views. — [CWE downloads](https://cwe.mitre.org/data/downloads.html)
- OWASP Cheat Sheets: one Markdown file per topic. — [cheatsheets folder](https://github.com/OWASP/CheatSheetSeries/tree/master/cheatsheets)
- CNCF glossary: Markdown entries under `content/`. — [cncf/glossary](https://github.com/cncf/glossary)
- roadmap.sh: one Markdown file per topic with a node id in the file name. — [repo](https://github.com/kamranahmedse/developer-roadmap)
- Exercism: a `concepts/` directory per language track; Python shows 67. — [exercism/python concepts](https://github.com/exercism/python/tree/main/concepts)

### Inferences
- A tool should index identifiers, titles and URLs only for share-alike or restricted sources, and keep that index separate from card prose.

### Gaps
- File-per-pattern layout of the CNCF glossary was not opened file by file. Azure's repo layout could not be checked.

## Open datasets, flashcard decks, knowledge graphs

### Takeaway
No open, curated, high-quality system-design card set keyed to code changes was found. The nearest are the system-design-primer Anki decks (CC BY 4.0) and the CNCF glossary.

### Cited Findings

| Dataset | Content | License | Notes |
|---|---|---|---|
| [system-design-primer decks](https://github.com/donnemartin/system-design-primer) | System design, exercises, OO design Anki decks | CC BY 4.0 (repo) | Interview oriented |
| [designdeck](https://github.com/teivah/designdeck) | 230+ system design cards | A LICENSE.md exists; name not read (indexer says "Other") | Check before any reuse |
| [Wikidata](https://www.wikidata.org/wiki/Wikidata:Licensing) | Knowledge graph | Structured data CC0; other namespaces text CC BY-SA 4.0 | A SPARQL count of instances of "software design pattern" (Q181593, incl. subclasses) returned 57 on 2026-12-22 |
| [Wikipedia](https://en.wikipedia.org/wiki/Wikipedia:Copyrights) | Articles and categories | CC BY-SA 4.0 (plus GFDL for most) | Share-alike |
| [Stack Overflow content, incl. tag wikis](https://stackoverflow.com/help/licensing) | Q&A | CC BY-SA 2.5 / 3.0 / 4.0 by contribution date | [ToS 2025-11-13](https://stackoverflow.com/legal/terms-of-service/public) limits other site copying to personal, noncommercial use; [data dump access](https://meta.stackexchange.com/questions/401324/announcing-a-change-to-the-data-dump-process) adds use conditions (2024) |
| [Exercism](https://raw.githubusercontent.com/exercism/problem-specifications/main/LICENSE) | Language concept trees and exercise specs | MIT (read for problem-specifications and [typescript track](https://raw.githubusercontent.com/exercism/typescript/main/LICENSE)) | Language concepts, not system design |
| [software-design Anki (apurvh)](https://github.com/apurvh/software-design) | Personal deck | not found | Last push 2022 (stale) |
| [Learn-X-in-Y flashcards](https://github.com/darigovresearch/Learn-X-in-Y-minutes-Flashcards) | Language syntax | CC BY-SA 3.0 (search highlight) | Off topic |

Teaching-suitability, as judgment: Wikidata is sparse (useful for IDs and aliases, not explanations); Wikipedia and Stack Overflow are uneven for beginners.

### Inferences
- Writing original cards is the practical path. Use Wikidata CC0 IDs for cross-references if needed.

### Gaps
- Stack Overflow tag wiki quality and coverage were not sampled. Wikipedia category trees were not inspected. AnkiWeb shared-deck terms were not checked.

## What career ladders list per level, and which concepts recur

### Takeaway
Across ladders the progression is: early career writes tested code inside an existing design; mid-level decomposes a problem into components and APIs and debugs within a service; senior owns design across boundaries, rollout, monitoring, failure domains and incidents.

### Cited Findings
- Dropbox [IC1](https://dropbox.github.io/dbx-career-framework/ic1_software_engineer.html): code fluency only (readable tested code, code review, reading unfamiliar code); no design or architecture craft items.
- Dropbox [IC2](https://dropbox.github.io/dbx-career-framework/ic2_software_engineer.html): understands existing designs; separation of concerns; breaks a simple problem into interacting components.
- Dropbox [IC3](https://dropbox.github.io/dbx-career-framework/ic3_software_engineer.html): independently designs components; testable, debuggable, hard-to-misuse APIs; decomposes problems; surfaces dependencies.
- Dropbox [IC4](https://dropbox.github.io/dbx-career-framework/ic4_software_engineer.html): designs across API/system boundaries; rollouts and deprecations with monitoring, paging and failure domains understood; scaling; success metrics. License: not found. Guideline version v2.9.1, date not shown.
- CircleCI matrix (2018 origin, older; E1-E6): E1 aware of service architecture, avoids interface-breaking changes; testing pyramid and happy/error paths; systematic debugging from single-service (E2) to cross-service (E3); observability starts at E2; design patterns and cost of future change at E4. Read via a [third-party adaptation](https://getlevell.com/templates/circleci-engineering-competency-matrix) that states the original is CC BY 4.0; the [CircleCI post](https://circleci.com/blog/why-we-re-designed-our-engineering-career-paths-at-circleci/) states no license.
- GitLab [Intermediate Backend](https://handbook.gitlab.com/handbook/engineering/careers/matrix/development/dev/backend/intermediate/): tests with every merge request, secure coding, authentication/authorization, API design, avoiding slow operations, monitoring API and database, debugging production, reducing tech debt. [Senior Backend](https://handbook.gitlab.com/handbook/engineering/careers/matrix/development/dev/backend/senior/) (indexed 2026-12-09): database constraints, cross-service production debugging, architecture by extending features, performance, reviews mindful of impact on other teams. Read as search highlights. Handbook license not checked.
- [jorgef/engineeringladders](https://github.com/jorgef/engineeringladders): Apache-2.0; its System axis is enhances, designs, owns, evolves, leads. — [README](https://raw.githubusercontent.com/jorgef/engineeringladders/master/README.md)
- [sdras/career-ladders](https://github.com/sdras/career-ladders): MIT; level detail not opened.
- [SFIA](https://sfia-online.org/en/about-sfia/licensing-sfia): proprietary skills framework; all use needs a licence, many personal and internal uses are free, redistribution is fee-bearing.
- [swyx list of public ladders](https://swyx.io/career-ladders) is dated 2020 (old).

### Inferences
- Recurring concepts to cover: testing strategy and edge cases; code review; separation of concerns and component boundaries; API design and backward compatibility; authentication/authorization and secure coding; data constraints and performance; debugging and observability; rollout, deprecation and migration; failure domains and incident response; technical debt and toil.
- A `level` field on cards (introduce / apply / design) can follow this progression without copying any ladder.

### Gaps
- Ladders are promotion rubrics from a few companies, not learning evidence. None of those read lists specific patterns such as idempotency. No infrastructure-specific ladder was read.

## Short card formats: what is supported

### Takeaway
The pattern form is well established and expert guidance favors short, optional-field cards; hard evidence on the ideal length of a concept card was not found.

### Cited Findings
- Fowler's survey of pattern forms (2006, revised 2020, older): Portland form usually under a page (problem, "therefore", solution); Coplien a couple of pages (problem, context, forces, solution); GoF about a dozen. He advises covering when a pattern does and does not apply, and omitting a section rather than filling it weakly. — [Writing software patterns](https://martinfowler.com/articles/writingPatterns.html)
- Nygard (2011, older): an ADR (context, decision, status, consequences) should be "one or two pages long." — [post](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions)
- Ivie (CHI 2024): explanations anchored next to generated code, typically 1-2 sentences, raised comprehension-question accuracy from 65.0% to 90.2% versus baseline in a lab study. These are code-expression explanations, not concept cards. — [paper](https://dl.acm.org/doi/10.1145/3613904.3642239)
- Exploratory study, 10 programmers (2025): step-by-step structure and adjustable detail were most valued; many preferred more detail on unfamiliar code. — [Brachman et al.](https://doi.org/10.1145/3708319.3733681)
- Controlled study, 61 Java developers (2024): linear code examples were read faster, with no substantial correctness difference; short and long examples also differed in time. — [arXiv 2404.02377](https://arxiv.org/html/2404.02377)
- Worked examples usually have 3-10 steps (cited in a 2024 study of LLM-generated examples). — [Jury et al.](https://doi.org/10.1145/3636243.3636252)

### Inferences
- Layered card: a 1-2 sentence glance, then at most one screen: problem, "therefore" solution, when not to use it, what to check in this diff, one apply question, source links. Make all but problem, solution and sources optional.
- "What to check in the diff" is this tool's own addition and not covered by any format above.

### Gaps
- No study comparing card lengths for software concepts was found. Search was brief.

## Licensing a repository that mixes code and content

### Takeaway
Use a permissive software license for code and CC BY 4.0 for cards, state per file which applies, and do not copy share-alike, NC or ND text into the cards.

### Cited Findings
- CC recommends against CC licenses for software; BY-SA 4.0 is one-way compatible with GPLv3; CC licenses are not revocable. — [CC FAQ](https://creativecommons.org/faq/) (2025-05-13)
- Mixed projects may use several licenses if it is explicit which applies to which part; say that code examples in documentation are under the software license. — [choosealicense](https://choosealicense.com/non-software/)
- CNCF precedent: source code Apache-2.0, documentation CC BY 4.0, with SPDX identifiers per file. — [CNCF license notices](https://github.com/cncf/foundation/blob/main/license-notices.md)
- REUSE 3.3 (2024): `LICENSES/` folder named by SPDX id, per-file headers or `REUSE.toml`. — [spec](https://reuse.software/spec-3.3/)
- ShareAlike does not force an SA license on a collection; it applies when a work is modified and shared. NC material "cannot be used commercially", even inside a collection; NonCommercial depends on the use, not the user. Many small excerpts that add up to a significant chunk require compliance. — [CC FAQ](https://creativecommons.org/faq/)
- CC BY material may go into a BY-SA work if BY terms are met. — [CC FAQ](https://creativecommons.org/faq/)
- ND prohibits sharing adaptations. — [CC FAQ](https://creativecommons.org/faq/)

### Inferences
- Pitfalls: (1) an adapted OWASP, AWS-docs, Wikipedia or MDN paragraph makes that card BY-SA; if ever needed, isolate it in its own file with its own SPDX id. (2) NC text would break the permissive promise for commercial users. (3) Paraphrasing SRE-book text closely risks being an adaptation, which ND forbids sharing. (4) CC BY requires attribution and marking of changes, so cards need `sources[]` with `relation: link | quote | adapted`, license and date. (5) A card shown beside a user's code and sent to a model carries its license with it; attribution should render in the UI.
- Suggested default: MIT or Apache-2.0 for code (Apache-2.0 adds a patent grant), CC BY 4.0 for card prose, code snippets in cards under the code license.

### Gaps
- Whether a tool-generated local record or model output quoting a card is an "adaptation" is unclear. Trademark limits on pattern or product names were not researched.

## Research limits
- The Firecrawl account ran out of credits during the run; WebFetch and Exa were used instead. Some pages (SWEBOK landing page, stackoverflow.com via WebFetch, GitHub API commit dates) were blocked, so several "maintained" entries are marked not checked.
