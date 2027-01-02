/**
 * The legal documents for the account-free V1: Terms and Privacy Policy.
 *
 * DRAFT, NOT IN FORCE, NOT LEGAL ADVICE. The account-based drafts for V2 are
 * `terms.ts` and `privacy.ts`; a build shows one pair or the other
 * (`apps/web/src/lib/legal.ts`). Every statement here was checked against the
 * code and a recorded browser run: docs/legal/V1_NETWORK_AUDIT.md. What is
 * still open is in docs/legal/V1_REVIEW_CHECKLIST.md. If V1 starts to send,
 * keep or collect something else, this file changes in the same commit.
 *
 * The version names are not plain numbers so they can never match an acceptance
 * of an account-based version (1.0.0, 2.0.0…).
 */

import {
  CONTACT_ADDRESS,
  OPERATOR_NAME,
  POSTAL_ADDRESS,
  PRODUCT_NAME,
  SUPPORT_EMAIL,
  type Terms,
} from './terms.js';

export const V1_TERMS: Terms = {
  version: 'v1-account-free-draft.2',
  effectiveDate: null,
  title: 'GradTools Terms of Use',
  intro:
    'These Terms cover the first version of GradTools, a website that keeps your academic records in your own browser. It has no accounts, no cloud sync and no AI features.',
  sections: [
    {
      n: 1,
      heading: 'Who runs GradTools',
      body: [
        `${PRODUCT_NAME} is run by ${OPERATOR_NAME}. Postal address: ${POSTAL_ADDRESS}. Contact: ${CONTACT_ADDRESS}.`,
        'It is an independent student project. It is not affiliated with, endorsed by or connected to Visvesvaraya Technological University (VTU).',
      ],
      legalReview: true,
    },
    {
      n: 2,
      heading: 'Who can use it',
      body: [
        '[Rules for students under 18, including whether a parent or guardian must agree: to be decided after legal review.]',
        'Use GradTools for your own studies. Import only documents you are entitled to use, and do not add another person’s records without their permission.',
      ],
      legalReview: true,
    },
    {
      n: 3,
      heading: 'Check the figures',
      body: [
        'GradTools works out SGPA, CGPA, attendance and similar figures from what you enter or import. Reading marks from documents and photos can go wrong, so check every value before you save it.',
        'Your university’s and college’s records are the official ones. If they differ from GradTools, rely on them. Do not use GradTools as proof of a result.',
        'Notices and exam dates shown in GradTools can be out of date. Check the official source.',
      ],
      legalReview: true,
    },
    {
      n: 4,
      heading: 'Your records and backups',
      body: [
        'Your records belong to you. They are kept in the browser you use, not on a GradTools server, so we cannot see, restore or move them.',
        'You can lose them if you clear the site’s data, uninstall the browser, lose the device, or if the browser clears old data by itself. Save a backup file regularly from Settings, Data & privacy.',
        'A backup file is not encrypted. Anyone who has it can read your records. Take care where you keep it and whom you send it to.',
      ],
      legalReview: true,
    },
    {
      n: 5,
      heading: 'Reporting a problem',
      body: [
        'You can choose to report a problem by email. Do not send passwords, your USN, marksheets or academic records that show who you are.',
      ],
    },
    {
      n: 6,
      heading: 'Fair use and other websites',
      body: [
        'Do not try to break into, overload or misuse GradTools or the services it runs on.',
        'Links to VTU and other websites open pages we do not control. Their own terms apply.',
        'The GradTools name and original content belong to the project. Third-party parts stay under their own licences.',
      ],
      legalReview: true,
    },
    {
      n: 7,
      heading: 'No guarantee',
      body: [
        'GradTools is a free, experimental project. It is provided as it is and may be wrong, change or stop. Opening it needs an internet connection.',
        'To the extent the law allows, the operator is not liable for loss caused by relying on GradTools without checking official records. Nothing here removes rights or liability that the law does not allow to be removed.',
      ],
      legalReview: true,
    },
    {
      n: 8,
      heading: 'Changes, law and disputes',
      body: [
        'If these Terms change in a way that matters, GradTools will show you the new version. A later version with accounts or sync will have its own Terms, and will not upload the records on this device unless you choose to.',
        '[Governing law and how disputes are handled: to be completed after legal review.]',
      ],
      legalReview: true,
    },
  ],
};

export const V1_PRIVACY_POLICY: Terms = {
  version: 'v1-account-free-draft.4',
  effectiveDate: null,
  title: 'GradTools Privacy Policy',
  intro:
    'This policy covers the first version of GradTools, as a website and as an Android app. It has no accounts, no cloud sync and no AI features. In short: GradTools does not send your academic records to us. The company that hosts the website receives ordinary connection data, and we receive what you choose to email us.',
  sections: [
    {
      n: 1,
      heading: 'Who is responsible',
      body: [
        `${PRODUCT_NAME} is run by ${OPERATOR_NAME}. It is an independent student project. Postal address: ${POSTAL_ADDRESS}. For privacy questions, requests or complaints: ${CONTACT_ADDRESS}.`,
      ],
      legalReview: true,
    },
    {
      n: 2,
      heading: 'What is kept on your device',
      body: [
        'Your browser, or the Android app, stores what you enter or import and save: profile details such as name, USN, college, branch and semester, results and marks, attendance, timetable, exam dates, calendars and backlogs. All of it is optional.',
        'It also stores settings and small notes, such as your theme, attendance target, which notices you have read, which result pages you opened, and that you have seen the first screen.',
        'Documents and photos are read on your device. We do not receive them. GradTools keeps the details you confirm and, for exam timetables, the file’s name. It does not keep a copy of the file.',
        'GradTools does not encrypt this storage. Someone who can use your browser or the app on your device can see it. On a shared computer, use Delete all my data when you finish.',
        'This version sets no cookies and has no advertising or analytics.',
      ],
    },
    {
      n: 3,
      heading: 'What the hosting company receives',
      body: [
        'The website is hosted by Vercel. When you open the website, your browser downloads the app from Vercel, and the photo reader the first time you use it. Vercel receives your IP address and the rough location it suggests, browser and device type, the time, and the address of the page or file requested.',
        'Some page addresses include a semester number, for example when you open or reload the result page for semester 4. They do not include your name, USN, marks or documents.',
        'We can see some of this in Vercel’s logs. We do not combine it with academic records, which we do not have. Vercel also uses connection data under its own privacy notice, and may handle it outside India. [How long the logs are kept and Vercel’s role in law: to be confirmed before release.]',
      ],
      legalReview: true,
    },
    {
      n: 4,
      heading: 'Backups, exports and copying',
      body: [
        'Save backup file and Print create a file or page that stays under your control. GradTools does not upload it. The backup is not encrypted.',
        'Your own device, browser, keyboard or cloud storage may copy files or browsing data elsewhere, for example if your downloads folder is synced. GradTools does not control that.',
        'Copy USN puts your USN on your device’s clipboard, where other apps may be able to read it.',
      ],
    },
    {
      n: 5,
      heading: 'If you email us',
      body: [
        `Reporting a problem is voluntary and uses your own email app. Reports go to ${SUPPORT_EMAIL}. The draft message contains only the app version, the type of browser and system and, after an error, that error’s ID. You can read, change or delete it before you send it.`,
        'If you send it, we receive your email address, your message and anything attached. Our mailbox is Gmail, provided by Google, so Google stores and handles the message under its own privacy notice and may do so outside India. Your own email provider handles it too.',
        'Please do not send passwords, your USN, marksheets or academic records that show who you are. If you send a screenshot, cover names, USNs and marks first.',
        'We use the message only to answer you and fix the problem. [How long reports are kept: to be decided. The proposal is up to 90 days after the problem is closed.] You can ask us to delete your report sooner.',
      ],
      legalReview: true,
    },
    {
      n: 6,
      heading: 'Other websites',
      body: [
        'Links to VTU open VTU’s own website. GradTools does not send your USN or records with the link. If you type or paste your USN there, VTU receives it from you.',
      ],
    },
    {
      n: 7,
      heading: 'What we do not do',
      body: [
        'We do not sell data, show advertising, track you across websites, or use your records to train AI. We do not give your records to your college, VTU or other students; we do not have them.',
      ],
    },
    {
      n: 8,
      heading: 'Your choices and rights',
      body: [
        'You can see, change and delete your records in GradTools at any time. Settings, Data & privacy, Delete all my data removes everything GradTools saved in that browser or app: your records, settings and notes. It cannot be undone, so save a backup first if you want to keep them. It does not remove backup files, printed pages or emails you sent. Clearing this site’s data in your browser also removes everything. We cannot do this for you, because the records are only on your device.',
        `For anything we do hold, such as an email you sent, you can ask for a copy, a correction or deletion by writing to ${CONTACT_ADDRESS}.`,
        '[Legal basis, how quickly we answer, the grievance contact, and how to complain to the Data Protection Board of India: to be completed after legal review.]',
      ],
      legalReview: true,
    },
    {
      n: 9,
      heading: 'Students under 18',
      body: [
        'GradTools does not ask your age, so it does not know who is under 18.',
        '[Whether a parent or guardian must agree, and how that would be checked: to be decided after legal review.]',
      ],
      legalReview: true,
    },
    {
      n: 10,
      heading: 'The Android app',
      body: [
        'The Android app carries its own copy of GradTools, so opening it does not contact Vercel. Your records are kept in the app’s private storage on your phone, not in your browser. The app and the website do not share records.',
        'If you turn on low-attendance alerts, the phone shows a notification that names the course. The alert is made on the phone. Recent Android versions ask before the app may show notifications, and you can turn them off in Android’s settings.',
        'The app is set so that Android does not include its data in cloud backups. Moving to a new phone with a transfer tool may still copy it. Save backup file writes the file where you choose, on the phone or in an app such as an online drive. If you choose an online drive, its provider receives the file.',
        'Delete all my data, clearing the app’s storage in Android’s settings, or uninstalling the app removes the records kept in the app. Backup files you saved stay where you put them until you delete them.',
        'Android and the web component the app uses come from Google and your phone’s maker, and work under their own privacy notices.',
        '[Where the app can be downloaded and what that place receives: to be completed before release.]',
      ],
      legalReview: true,
    },
    {
      n: 11,
      heading: 'Changes',
      body: [
        'If the app starts to collect or send something new, we will update this policy first and tell you in the app. Accounts, sync or AI features would come with their own policy and would not start without your choice.',
      ],
      legalReview: true,
    },
  ],
};
