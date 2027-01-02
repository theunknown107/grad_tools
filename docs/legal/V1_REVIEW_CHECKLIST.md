# V1 Terms and Privacy Policy: review checklist

**Draft — not in force. Not published, not reviewed by a lawyer.** Prepared 2026-12-26.

This covers the account-free V1 only. The account-based drafts for V2 are kept separately
([REVIEW_STATUS.md](REVIEW_STATUS.md)).

| V1 document | Version | Source |
| --- | --- | --- |
| Terms of Use | v1-account-free-draft.2 | [legal-v1.ts](../../packages/shared-types/src/legal-v1.ts), `V1_TERMS` |
| Privacy Policy | v1-account-free-draft.4 | same file, `V1_PRIVACY_POLICY` |

The questions below are for a qualified lawyer in India. Nothing here is a legal conclusion. The
official Act and Rules could not be opened while preparing this, so their content comes from
third-party copies, linked at the end. The lawyer should work from the Gazette text.

## 1. Facts only the operator can supply

Do not guess any of these. The postal address and the Android download place still show as bracketed
blanks in the documents.

- [x] Name of the person who runs GradTools (`OPERATOR_NAME`): Salman Kadalgi, supplied 2027-01-02
- [ ] Whether that is the full legal name, if the law requires it
- [ ] Whether any entity is registered. The drafts say only "independent student project"
- [ ] Postal address, if one is required (`POSTAL_ADDRESS`)
- [x] Contact address for legal and privacy requests (`CONTACT_ADDRESS`): support.gradtools@gmail.com
- [x] Dedicated GradTools support mailbox (`SUPPORT_EMAIL`): support.gradtools@gmail.com
- [x] The mailbox provider: Google (Gmail)
- [ ] Who can read the mailbox
- [ ] Where the Android app will be downloaded from
- [ ] The operator's own age, if under 18

## 2. Students under 18

Many first-year students may be 17. V1 does not ask for age.

- [ ] Can a student under 18 agree to the Terms at all? Is a parent's agreement needed, or should the
      Terms be a notice instead of something to accept?
- [ ] The Act defines a child as anyone under 18 and requires a parent's verifiable consent before a
      child's personal data is processed [1][2]. Does that reach data that stays in the student's own
      browser, which the operator never receives?
- [ ] Does it reach the two things that are received: hosting logs and voluntary emails?
- [ ] If consent is needed for emails, how would it be verified under Rule 10 [3]? Would asking under-18s
      to have a parent write be enough?
- [ ] Section 9 also bars tracking and targeted advertising to children [2]. V1 has neither. Confirm that
      ordinary hosting logs are not tracking.
- [ ] The Fourth Schedule has a limited exemption for educational institutions [4]. An independent student
      project should not assume it applies. Confirm.
- [ ] Should V1 ask for age, limit use to 18 and over, or say something specific to under-18s? Asking for
      age collects more data than V1 does today.
- [ ] Is extra wording needed so that a 17-year-old and a parent can understand the notice?

## 3. Indian privacy requirements

**Digital Personal Data Protection Act 2023 and Rules 2025**

- [ ] Is the operator a data fiduciary for records held only in the student's browser? For hosting logs?
      For support emails?
- [ ] Does the exemption for an individual's personal or domestic purpose [5] have any relevance? The
      drafts do not rely on it.
- [ ] Start dates. Third-party copies of Rule 1 put most duties, including notice, breach reports,
      children and rights, at 18 months after publication, about 13 May 2027 [6]. A shorter period has been
      reported as a proposal; no change was found [7]. Confirm the current position.
- [ ] Notice: do Privacy Policy sections 2, 3 and 5 meet Rule 3 [8]?
- [ ] Legal basis for logs and for emails: consent, or a use the Act already permits?
- [ ] Rights: access, correction, erasure, nomination and complaints. Name a grievance contact and a reply
      period. Rule 14 is reported to allow at most 90 days [9].
- [ ] How long to keep support emails. The draft proposes up to 90 days after the problem is closed.
- [ ] A short plan for a breach of the mailbox or the hosting account, including who is told and when
      (Rule 7 [10]).
- [ ] Transfer outside India: Vercel and the mailbox provider may process data abroad.

**Other rules to check**

- [ ] Section 43A of the Information Technology Act and the 2011 sensitive-data rules, which are reported
      to apply until the new Act replaces them [11]. Does V1 receive anything they cover?
- [ ] CERT-In directions of 2022 on incident reports and keeping logs: do they apply to a student project
      on shared hosting?
- [ ] Consumer law: is the "no guarantee" clause valid for a free service?
- [ ] Governing law and where disputes are heard.
- [ ] Is use of the VTU name acceptable with the "not affiliated" statement?

## 4. Hosting

- [ ] Vercel's role. Its privacy notice says it receives visitors' IP address, location derived from it and
      system information [12]. No retention period for that was found. Its documentation gives one hour for
      runtime logs on the Hobby plan [13]; that is not a full answer for all data Vercel holds.
- [ ] Are Vercel's data-processing terms in place for this account's plan?
- [ ] The Hobby plan is for personal or non-commercial use [14]. Confirm the pilot fits, and check again
      before taking donations, sponsorship or payment.

## 5. Checks in the product before publishing

- [ ] Every bracketed blank in `legal-v1.ts` and the four constants in `terms.ts` is filled
- [ ] The network audit still passes on the build to be released
      ([V1_NETWORK_AUDIT.md](V1_NETWORK_AUDIT.md))
- [ ] The Android app is audited, if it is released. The Privacy Policy describes it (section 10) from
      the code; no network audit has run on a phone. The Terms still describe the website only
- [ ] On a real phone, the Android app saves a backup file and restores it
- [ ] A test email to the support address arrives
- [ ] `version` loses `-draft` and `effectiveDate` is set, with the lawyer's sign-off recorded below
- [ ] Decide whether students must accept the V1 Terms or only be shown them. Today the draft is shown once
      and nothing is accepted. When `effectiveDate` is set, the app asks for acceptance of that version and
      records it in that browser only

A production build stops with an error while the documents for that build are still drafts
(`apps/web/vite.config.ts`).

## Sign-off

| Reviewed by | Role | Date | Documents and versions | Result |
| --- | --- | --- | --- | --- |
| | | | | |

## Sources

Read on 2026-12-26. Items 1–6 and 8–11 are third-party copies or commentary, not the Gazette.

1. [Act, section 2 (definition of child)](https://dpdpa.com/dpdpa2023/chapter-1/section2.html)
2. [Act, section 9](https://dpdpa.com/dpdpa2023/chapter-2/section9.html)
3. [Rules, rule 10](https://dpdpa.com/dpdparules/rule10.html)
4. [Rules, Fourth Schedule](https://www.dpdpa.com/schedule/schedule4.html)
5. [Act, section 3](https://dpdpa.com/dpdpa2023/chapter-1/section3.html)
6. [Rules, rule 1](https://dpdpa.com/dpdparules/rule1.html)
7. [Status of the 12-month proposal](https://dpdprules.org/blog/dpdp-18-months-to-12-months-proposal)
8. [Rules, rule 3](https://dpdpa.com/dpdparules/rule3.html)
9. [Rules, rule 14](https://dpdpa.com/dpdparules/rule14.html)
10. [Rules, rule 7](https://dpdpa.com/dpdparules/rule7.html)
11. [Act, section 44](https://www.dpdpa.com/dpdpa2023/chapter-9/section44.html)
12. [Vercel privacy notice](https://vercel.com/legal/privacy-notice)
13. [Vercel runtime logs](https://vercel.com/docs/logs/runtime)
14. [Vercel terms, section 4](https://vercel.com/legal/terms)

Official overview: [Press Information Bureau explainer on the Rules](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf).
