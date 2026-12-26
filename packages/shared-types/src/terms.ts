/**
 * Terms & Conditions: the single authoritative version, its content, and the
 * acceptance contract (TERMS-AND-ONBOARDING).
 *
 * ONE SOURCE OF TRUTH. `CURRENT_TERMS.version` is what a user's acceptance is
 * keyed on; bump it when the terms change and every user is asked to re-accept
 * (their profile is untouched).
 *
 * DRAFT, NOT IN FORCE. Every clause describes verified behaviour, but nothing
 * here is legal advice and no lawyer has reviewed it. Clauses needing review
 * carry `legalReview: true`; docs/legal/REVIEW_STATUS.md records each one and
 * everything that must be filled in before release (operator, contact address,
 * effective date). The companion Privacy Policy is `privacy.ts`.
 */

import { z } from 'zod';

export interface TermsSection {
  readonly n: number;
  readonly heading: string;
  /** Paragraphs, rendered in order. Plain text — no markup. */
  readonly body: readonly string[];
  /** Flags a clause that a qualified lawyer must review before release. */
  readonly legalReview?: boolean;
}

/** The name shown to the public. A project name, not a company or a legal entity. */
export const PRODUCT_NAME = 'GradTools — Independent Student Project';

/**
 * Who runs GradTools and where to reach them. NEVER GUESS THESE: only the
 * operator can supply them, and the address must be one they accept being public.
 */
export const OPERATOR_NAME = '[operator name: to be supplied before release]';
export const CONTACT_ADDRESS = '[contact address: to be supplied before release]';
export const POSTAL_ADDRESS =
  '[postal address: to be supplied before release, if the law requires one]';
/** The dedicated GradTools mailbox for problem reports. Never a personal address. */
export const SUPPORT_EMAIL = '[GradTools support email: to be supplied before release]';

/** A versioned legal document: the Terms, and the Privacy Policy. */
export interface Terms {
  readonly version: string;
  /** The publication date (YYYY-MM-DD), or null while the text is a draft. */
  readonly effectiveDate: string | null;
  readonly title: string;
  readonly intro: string;
  readonly sections: readonly TermsSection[];
}

export const CURRENT_TERMS: Terms = {
  version: '2.0.0-draft.2',
  effectiveDate: null,
  title: 'GradTools Terms & Conditions',
  intro:
    'These Terms govern your use of GradTools. Please read them and the Privacy Policy before continuing. GradTools is a student academic tool and is not a substitute for official university records.',
  sections: [
    {
      n: 1,
      heading: 'Acceptance of these Terms',
      body: [
        'By ticking the acceptance box and continuing, you confirm that you have read and agree to these Terms. If you do not agree, do not continue.',
        'If you accept while signed out, the version you accepted is saved in that browser only. Nothing is sent to our server, no account is created, and the entry is not linked to an account you make later.',
        'If you accept while signed in, our server records your account ID, the version, and the date and time. Syncing requires that record. It is kept until you delete your account.',
        'Each browser, device and web address keeps its own local entry. When you sign in somewhere new, we check whether your account has already accepted this version and, if it has, do not ask again. We never accept these Terms for you. If we cannot check, we show them; accepting the same version again does not create a second server record or change the original date.',
      ],
      legalReview: true,
    },
    {
      n: 2,
      heading: 'Eligibility and your account',
      body: [
        'You can use GradTools without an account. An account is needed only for sync, account export, AI document reading and support history.',
        'Sign-in is handled by Clerk, our authentication provider. GradTools does not receive or store your password.',
        'Keep access to your account secure, and tell us if you think someone else has used it.',
        'If you are under 18, you need the permission of a parent or guardian to create an account. [How that permission is checked: to be decided after legal review.]',
      ],
      legalReview: true,
    },
    {
      n: 3,
      heading: 'Accuracy of the information you enter',
      body: [
        'You are responsible for the accuracy of the details you enter, including your name, University Seat Number (USN), college, scheme, branch and academic records.',
        'GradTools calculates from what you provide. Incorrect input produces incorrect results.',
      ],
    },
    {
      n: 4,
      heading: 'What GradTools does',
      body: [
        'GradTools helps you record and understand your academic progress: results, SGPA and CGPA, attendance, a bunk planner, a timetable and related tools.',
        'Your academic records are stored in your browser or app on your own device. They are copied to our database only if you sign in and choose to sync.',
        'The app still uses the internet without an account: it loads pages, public notices and reference data from our server, and it contacts Clerk to check whether you are signed in. The Privacy Policy lists what those requests involve.',
      ],
    },
    {
      n: 5,
      heading: 'Importing and reading documents',
      body: [
        'GradTools reads the result cards, calendars, schemes and timetables you import on your own device, unless you turn on Read with AI.',
        'Read with AI is off by default. It is offered only when you are signed in, your account has accepted the current Terms and the feature is available. Accepting these Terms does not turn it on: each time, you are shown what is sent and to whom, and asked to agree.',
        'When it is on, each photo you add, or a picture of the first page of a PDF, is sent to our server and passed to a third-party AI service. Leave it off if you do not want a document to leave your device.',
        'Import only documents you are entitled to use. Do not import another person’s records without their permission.',
      ],
    },
    {
      n: 6,
      heading: 'Limitations of automated extraction',
      body: [
        'Automated reading of documents and photographs is imperfect. Extracted codes, titles, marks, dates and timetable entries may be incomplete or incorrect, especially from poor scans or photos.',
        'GradTools marks items it is unsure about for your review, but it cannot catch every error.',
      ],
    },
    {
      n: 7,
      heading: 'Your responsibility to review results',
      body: [
        'Check the academic data GradTools extracts or calculates before relying on it.',
        'Official results and academic standing come from your university. If GradTools and your university disagree, the university’s record is the one that counts.',
      ],
      legalReview: true,
    },
    {
      n: 8,
      heading: 'Data storage, privacy and deletion',
      body: [
        'The Privacy Policy explains what is stored, where, for how long, who can access it and which companies process it. Please read it alongside these Terms.',
        'Other GradTools users cannot read your synced records. The people who administer the GradTools database can technically access them, as can the hosting provider to the extent its own terms allow.',
        'Deleting a synced record erases its content from our database. A short entry without that content stays, so that an old copy on another device cannot bring the record back.',
        'You can delete your account and its synced data in the app. The copy on your device stays until you remove it.',
      ],
      legalReview: true,
    },
    {
      n: 9,
      heading: 'Third-party services',
      body: [
        'GradTools depends on other companies for hosting, sign-in and its database, and for AI document reading if you turn it on. The Privacy Policy names them and says what each receives.',
        'Their own terms also apply to their services. Links to outside websites, such as VTU, take you to services we do not control.',
        'GradTools does not sell your data or use it for advertising.',
      ],
      legalReview: true,
    },
    {
      n: 10,
      heading: 'Acceptable use',
      body: [
        'Use GradTools only for your own legitimate academic purposes.',
        'Do not try to access other users’ data, disrupt the service, upload malicious content, or misuse the application or its providers.',
      ],
    },
    {
      n: 11,
      heading: 'Service availability',
      body: [
        'GradTools is an experimental student project, provided as it is and as available. We do not promise that it will always be online or free of errors.',
        'Records already on your device can be used offline. Sync and other online features depend on your connection and on our providers.',
        'Keep your own backup of anything important. You can save a backup file from the Account page.',
      ],
      legalReview: true,
    },
    {
      n: 12,
      heading: 'Intellectual property',
      body: [
        'The GradTools name, application and original content belong to the GradTools project, except for third-party components, which remain under their own licences. Your academic data remains yours.',
        'You allow us to store and process the data you sync only as needed to run the features you use.',
        'GradTools is an independent student project. It is not affiliated with, endorsed by or connected to Visvesvaraya Technological University (VTU).',
      ],
      legalReview: true,
    },
    {
      n: 13,
      heading: 'Account termination',
      body: [
        'You may stop using GradTools or delete your account at any time.',
        'We may suspend or close an account that breaks these Terms, puts other users at risk or misuses the service. Where it is safe and lawful, we will tell you why and give you a chance to export your synced data first.',
      ],
      legalReview: true,
    },
    {
      n: 14,
      heading: 'Disclaimers and limitation of liability',
      body: [
        'To the extent the law allows, GradTools comes without warranties, and the operator is not liable for loss caused by relying on figures it displays without checking them against official records.',
        'Nothing in these Terms removes rights or liability that the law does not allow to be removed.',
      ],
      legalReview: true,
    },
    {
      n: 15,
      heading: 'Changes, governing law and contact',
      body: [
        'We may update these Terms. When we do, the version changes and you will be asked to accept the new version. This does not reset your profile.',
        '[Governing law and how disputes are handled: to be completed after legal review.]',
        `${PRODUCT_NAME} is operated by ${OPERATOR_NAME}. Contact: ${CONTACT_ADDRESS}.`,
      ],
      legalReview: true,
    },
  ],
};

/* -------------------------------------------------------------------------- */
/* Acceptance contract                                                        */
/* -------------------------------------------------------------------------- */

/** The client POSTs the exact version it displayed; the server rejects any other. */
export const termsAcceptanceInputSchema = z.object({ version: z.string().min(1).max(40) }).strict();
export type TermsAcceptanceInput = z.infer<typeof termsAcceptanceInputSchema>;

/** A recorded acceptance: the exact version and when it was accepted. */
export const termsAcceptanceSchema = z.object({
  version: z.string(),
  acceptedAt: z.string(),
});
export type TermsAcceptance = z.infer<typeof termsAcceptanceSchema>;

export const TERMS_ROUTES = {
  /** Record the authenticated user's acceptance of the current Terms version. */
  acceptance: '/api/v1/me/terms-acceptance',
} as const;
