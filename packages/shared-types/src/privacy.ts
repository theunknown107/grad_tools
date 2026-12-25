/**
 * The Privacy Policy: what GradTools stores, where, for how long, and who
 * processes it.
 *
 * DRAFT, NOT IN FORCE, NOT LEGAL ADVICE. Every statement was checked against
 * the code; docs/legal/REVIEW_STATUS.md lists the evidence, the placeholders
 * and what a lawyer still has to settle. If the code changes what is collected,
 * sent or kept, this file changes in the same commit.
 */

import { CONTACT_ADDRESS, OPERATOR_NAME, PRODUCT_NAME, type Terms } from './terms.js';

export const PRIVACY_POLICY: Terms = {
  version: '1.0.0-draft.2',
  effectiveDate: null,
  title: 'GradTools Privacy Policy',
  intro:
    'This policy explains what GradTools stores, where it is kept, who can see it, which companies process it and how to remove it.',
  sections: [
    {
      n: 1,
      heading: 'Who we are',
      body: [
        `${PRODUCT_NAME} is run by ${OPERATOR_NAME}. It is not a registered company. The operator decides how the personal data described here is used.`,
        `For privacy questions, requests or complaints, write to ${CONTACT_ADDRESS}.`,
      ],
      legalReview: true,
    },
    {
      n: 2,
      heading: 'What stays on your device',
      body: [
        'Without an account, your academic records stay in your browser or app: profile details, results, attendance, timetable, exam dates, settings and anything you import. Browser storage is not encrypted by GradTools, so someone who can use your device may be able to read it.',
        'Even when you sync, some records stay on the device: the attendance history for each class, changes made to the timetable for one date, grade-card SGPA entries, imported calendars and exam dates, and backup files.',
        'GradTools also keeps small entries on the device for the theme, the Terms version accepted there, whether first-time setup is finished, and sign-in state.',
      ],
    },
    {
      n: 3,
      heading: 'What is sent even without an account',
      body: [
        'Opening GradTools contacts our hosting provider, Vercel, which receives ordinary connection data such as your IP address, browser type, the address requested and the time.',
        'The app requests public notices, colleges, branches and schemes from our server. Your IP address is used briefly in memory to limit excessive requests. Our own request log records the address requested, the outcome and a reference number; it leaves out search words and does not deliberately record your name, email or USN.',
        'Where accounts are enabled, your browser also contacts Clerk before you sign in, to check for an existing session. Clerk receives connection data and stores cookies and similar entries in your browser. No academic records are included.',
        'If you send a problem report, our server receives the category, what you write, and limited technical details such as the page, app version, browser and operating system family. Do not include marks, passwords or your USN in a report.',
      ],
    },
    {
      n: 4,
      heading: 'What is stored if you create an account',
      body: [
        'Clerk stores your email address, sign-in method, sessions and, if you set one, your password in protected form. If you use Google, Google and Clerk exchange the details needed to sign you in, which can include your name and profile picture.',
        'As soon as you are signed in and the app contacts our server, our database creates an account entry holding your Clerk account ID and the creation time. This happens before you sync any academic record.',
        'If you accept the Terms while signed in, we store the version, date and time against that account ID.',
      ],
    },
    {
      n: 5,
      heading: 'What is stored if you sync',
      body: [
        'Nothing academic is uploaded until you choose to sync. Syncing then copies your profile (such as name, USN, college, scheme, branch, admission details and semester), semesters, subjects, results and marks, attendance totals, weekly timetable and backlogs to our database.',
        'Name and USN are optional. We do not ask for your date of birth, phone number, home address, university password or payment details.',
        'We may also store notices matched to your profile, and whether you have read them.',
      ],
    },
    {
      n: 6,
      heading: 'AI document reading',
      body: [
        'Read with AI is off by default. It is offered only when the operator has set it up and your account has accepted the current Terms. Signing in or accepting the Terms does not turn it on. With it off, documents are read on your device.',
        'Each time you turn it on, we show what will be sent and ask you to agree. Your agreement covers the documents you add while it is on. It ends when you turn it off or leave the import, and we do not keep a record of it.',
        'With it on, each photo you add, or a picture of the first page of a PDF, goes to our server and then to OpenRouter, which passes it to a company running the AI model. The picture can contain anything visible on the page, including a name, USN, photo, date of birth, parents’ names and marks.',
        'We ask OpenRouter to use only model providers that agree not to keep or collect the content. That is their commitment, not something we can check. OpenRouter can still keep information about the request itself, and its own policy describes exceptions.',
        'Our server does not save the picture or the extracted text. The result returns to your device, and nothing is saved until you confirm it.',
      ],
      legalReview: true,
    },
    {
      n: 7,
      heading: 'Why we use this data',
      body: [
        'We use it to provide the features you ask for, keep accounts secure, prevent misuse, fix faults and answer you. We do not sell it, show advertising, run third-party analytics or use your records to train AI models.',
        'We rely on your consent for the account, sync and AI reading. You can withdraw it by turning off AI reading, signing out (which stops sync) or deleting your account. [Legal basis for security logs and support records: to be confirmed after legal review.]',
      ],
      legalReview: true,
    },
    {
      n: 8,
      heading: 'Who can see it',
      body: [
        'Other users cannot read your synced records; the database checks the owner of each record on every request.',
        'The people who administer the GradTools database can technically read what is stored there. They should do so only to run, repair or secure the service, or where the law requires it.',
        'Support staff tools show account references, technical events and what you wrote in a report. They do not show your marks or attendance.',
        'We do not give your records to your college, VTU or other students.',
      ],
      legalReview: true,
    },
    {
      n: 9,
      heading: 'Companies that process data for us',
      body: [
        'Vercel hosts the website and runs our server code. It handles all traffic to GradTools, including synced data in transit. Our server code runs in Mumbai; Vercel’s network and logs may involve other countries.',
        'Supabase hosts the databases holding synced records, account entries, Terms acceptances and support records. They are located in Mumbai, India.',
        'Clerk provides sign-in and stores account and session details, mainly in the United States.',
        'Google is involved only if you choose Google sign-in.',
        'OpenRouter, and the AI model provider it selects, are involved only if you turn on Read with AI. Processing may take place outside India.',
        'Each company also works under its own terms and may use further suppliers.',
      ],
      legalReview: true,
    },
    {
      n: 10,
      heading: 'Cookies and browser storage',
      body: [
        'Clerk uses cookies and browser storage to keep you signed in and to protect sign-in. Clerk describes its sign-in cookies as necessary, and they cannot be switched off individually. On test versions of GradTools, Clerk also stores a development session entry and may send technical usage information.',
        'GradTools uses browser storage for your records and settings. We do not use advertising or third-party analytics cookies.',
        'Test versions hosted on Vercel can also load the Vercel toolbar, which contacts Vercel.',
        'Clearing the site’s data in your browser removes these entries and also deletes any academic records that exist only there. Save a backup first.',
      ],
    },
    {
      n: 11,
      heading: 'How long data is kept',
      body: [
        'On your device: until you delete it, clear the site’s data or uninstall the app. Signing out does not delete it.',
        'Synced records: until you delete them or your account. Deleting a synced record erases its content from our database, and your other devices remove their copy when they next sync, unless you changed it there. Your profile is kept until you delete your account.',
        'Deletion entries: when a synced record is erased we keep its random identifier, the kind of record, a version number and the time, linked to your account ID. They contain no marks, subjects or other content. They stop an old copy on another device from being uploaded again, and are kept until you delete your account.',
        'Inactive accounts: we do not currently delete them automatically. If that changes, we will update this policy and tell you first.',
        'Terms acceptance: until you delete your account.',
        'Support reports and technical events: up to about 90 days, or until you delete your account if they belong to one. Clean-up runs when our server starts, so removal can be somewhat later.',
        'Provider logs and any provider backups: for the period each provider sets, which we do not control.',
      ],
      legalReview: true,
    },
    {
      n: 12,
      heading: 'Deleting your account and exporting data',
      body: [
        'Account, then Data & privacy, then Delete my account removes your support history first, then your account entry and everything linked to it, and then your Clerk sign-in. It cannot be undone. If a step fails, try again or contact us. Copies on your devices stay until you remove them.',
        'Problem reports sent while signed out are not linked to you, so account deletion does not remove them. They expire as described above.',
        'Download my data gives you your profile and synced records, and the deletion entries described above. It does not include support reports, notices, your Terms acceptance or the sign-in details held by Clerk. Ask us if you want a copy of those.',
      ],
      legalReview: true,
    },
    {
      n: 13,
      heading: 'Your choices and rights',
      body: [
        'You can use GradTools without an account, leave optional fields blank, correct your records, export them and delete your account.',
        'Depending on the law that applies to you, you may also have rights to be told how your data is used, to have it corrected or erased, to name someone to act for you, and to complain to a data protection authority. Contact us first and we will try to resolve it. [Response time and complaint route: to be completed after legal review.]',
      ],
      legalReview: true,
    },
    {
      n: 14,
      heading: 'Students under 18',
      body: [
        'If you are under 18, ask a parent or guardian before creating an account. You can use GradTools without one. [How permission is verified: to be decided after legal review.]',
      ],
      legalReview: true,
    },
    {
      n: 15,
      heading: 'Security',
      body: [
        'Connections use HTTPS, sessions are checked on our server, and database rules limit each account to its own records. No system is completely secure.',
        'If we learn of a breach affecting your data, we will tell affected users and any authority the law requires.',
      ],
      legalReview: true,
    },
    {
      n: 16,
      heading: 'Changes to this policy',
      body: [
        'We will update this policy when our practices or providers change, and change its version and date. If a change materially affects how your data is used, we will tell you in the app before it applies.',
      ],
    },
  ],
};
