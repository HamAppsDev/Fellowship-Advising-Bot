# Fellowship Finder

A web tool to help Hamilton College students see which fellowships to consider and when to apply. A student answers a few questions, sees which awards may fit and when they are due, saves a shortlist, and takes it to a meeting with the Director of Student Fellowships.

An unofficial student project by HamApps, made at the request of the Director of Student Fellowships. Not an official Hamilton College website.

## Where things stand

A draft preview is online for reviewers, hidden from search engines. It has not launched, and the award data is still a draft.

Every push to `main` updates the preview, usually within a few minutes. If a test fails, the preview stays as it was; the repository's Actions tab shows why.

| Phase | What it covers | Status |
|---|---|---|
| 1 | Award data | Drafted, waiting for the fellowships office's review |
| 2 | Browse, questionnaire and shortlist | Built, waiting for review |
| 3 | Optional AI help | Built, and on for the preview site (OpenAI's gpt-oss-120b on Amazon Bedrock) |
| 4 | Accuracy check | Not run yet for the two-step search. The earlier design scored 62 and 63 of 63 |
| 5 | Privacy, accessibility and launch | Privacy page drafted, needs a named contact |

## See the site

```
npm install
npm start
```

Then open <http://localhost:4173>. Only your computer can reach it. Press Ctrl+C in the terminal to stop it. After changing a file, refresh the page.

The AI boxes are off on your computer, and on for the preview. To see them here with practice replies, run `npm run start:demo` instead. It uses keyword matching, not a real AI, and sends nothing outside your computer.

## Start here

| If you want to... | Open |
|---|---|
| See what still needs deciding, and answer it | [QUESTIONS.md](QUESTIONS.md) |
| See the problems found in the award pages | [gaps-report.md](gaps-report.md) |
| Review or correct awards without code | [data/awards-for-review.xlsx](data/awards-for-review.xlsx) (start with its "How to use" tab) |
| Switch on the AI, or see what it costs | [docs/ai-setup.md](docs/ai-setup.md) |
| See the data the website uses | [data/awards.json](data/awards.json) |

## How the page works

The AI search sits on top, with filters and every award below. Both narrow the same list. A student:

1. Tells the AI what they want to do, types part of an award's name, or scrolls the list. The AI only filters the list: it writes nothing. The soonest deadlines come first, and awards that have closed for this cycle are in a "Past deadlines" menu at the end.
2. Picks a year, citizenship, GPA range, purpose or application process to narrow it further. These filters are separate from the AI search, and none is sent to the AI. Everything is optional. Awards that probably don't fit move to the end, with the reason.
3. Opens an award to see its own page, with a menu that jumps to About, Who can apply, Deadline, How to apply and Links.
4. Saves awards with the star, then opens them from the Guest icon at the top to print them or add the dates to a calendar. Saved awards are kept in that browser on that device, with no login or database. Nothing else a student picks is kept.

Terms and Privacy have their own pages, linked at the bottom. Until the fellowships office has checked every award, Terms says so.

The look uses Hamilton's blue and buff. Hamilton's own font, Mallory, is licensed to the college, so the site uses Commissioner, a free font (`site/commissioner-license.txt`).

One box handles search and questions. Typing part of an award's name finds it in the browser, for free. Only other searches go to the AI. A search never changes the filters below it, but both narrow the same list.

Each search starts fresh. If the AI is off, everything else still works.

## How the AI help works

A search takes up to two short steps, so the AI never reads the whole award list unless it has to:

1. **The AI picks filters.** It sees what the student typed and our categories (purpose, field, class year, citizenship, deadline month, nomination), but no awards.
2. **Code narrows the list**, for free. An award is dropped only if its own data rules it out, so one with no stated field stays in.
3. **The AI picks from what is left**, by reading those awards' names, descriptions and fields.

It stops after step 2 when the student names an award, or when the filters say it all, as in "What is there for sophomores?" The AI writes nothing that students see.

- **Model:** gpt-oss-120b, an open-weight OpenAI model, run by Amazon Bedrock in Ohio (`us-east-2`).
- **Privacy:** personal details such as emails and GPAs are removed first. The AI turns itself off unless Amazon's data retention setting is "none".
- **Cost:** estimated at $0.0002 to $0.0007 a search, from the amount of text sent. It was $0.0013 when every search sent all 78 awards. The AI stops at $10 a month or 600 requests a day, whichever comes first. A search takes one or two requests.

## What's in each folder

```
site/       The website. match.js holds the matching rules, format.js the dates,
            calendar file and shortlist text, and app.js draws the page.
            ai.js is the only file that talks to the AI, and redact.js removes
            personal details first.
server/     The AI function: handler.js makes the decisions, narrow.js cuts the
            award list down for free, prompts.js instructs the
            model, aws.js talks to Amazon, and demo.js is the practice stand-in.
infra/      AWS templates. hosting.yaml is the preview site, github-deploy-role.yaml lets GitHub
            update it, and template.yaml is the AI function (deployed and on).
docs/       Guides.
data/       awards.json is the master copy. The spreadsheet is made from it.
            concentrations.json lists Hamilton's concentrations and our field groups.
scripts/    Tools that collect, check, export and import the data, and run the site.
tests/      Automatic tests for the data, matching rules, privacy and accessibility.
dist/       The finished site for hosting. Not in Git; made by "npm run build".
build/      The bundled AI function. Not in Git; made by "npm run build:server".
cache/      Saved copies of Hamilton's pages. Not in Git; made by "npm run fetch".
```

## Set up everything

You need [Node.js](https://nodejs.org) 20 or later, and Edge or Chrome for the site tests. In this folder, run:

```
npm install
npm run fetch
npm run links
npm test
```

`fetch` takes about three minutes because it waits between pages, as Hamilton's site asks. The checks and tests need those saved pages, so run it first on a new computer.

## Commands

| Command | What it does |
|---|---|
| `npm start` | Runs the site on your computer |
| `npm run start:demo` | Runs the site with practice AI replies |
| `npm run build:server` | Bundles the AI function. Run it again whenever the award data changes. It deploys nothing |
| `npm run build` | Checks the data, then writes the finished site to `dist/`. It publishes nothing |
| `npm run ai:preflight -- PROJECT-ID` | Checks the AI's privacy settings and sends one test question. Needs AWS access |
| `npm run ai:accuracy -- PROJECT-ID` | Sends 10 made-up searches to the real AI and scores the replies. Needs AWS access and costs about 1 cent |
| `npm run check` | Checks that values are allowed, quotes appear on Hamilton's pages, and the data matches the list page |
| `npm test` | Runs every test: data, spreadsheet, matching rules, the AI function, and the site in a real browser |
| `npm run gaps` | Rewrites `gaps-report.md` from the data. Run `npm run links` first on a new computer |
| `npm run links` | Tests whether links to outside sites open |
| `npm run sheet:export` | Makes a new review spreadsheet. **This replaces the existing one** |
| `node scripts/text.mjs truman` | Prints the saved text of any award page whose address contains that word |

## Common tasks

### Load corrections from the spreadsheet

1. Save the returned file under a new name, such as `data/returned.xlsx`, so an export can't overwrite it.
2. Preview the changes. Nothing is saved yet:
   ```
   node scripts/sheet.mjs import data/returned.xlsx
   ```
3. If they look right, save them:
   ```
   node scripts/sheet.mjs import data/returned.xlsx --save
   ```
4. If a correction answers a question, delete that question from the award's `review_notes` in `data/awards.json`. This is not automatic.
5. Run `npm test`, `npm run gaps` and `npm run sheet:export`.

If anything in the file is invalid, the import lists the problems and saves nothing.

### Check whether Hamilton's pages have changed

1. Delete the `cache` folder.
2. Run `npm run fetch`, `npm run links` and `npm run check`.
3. Each error names an award that no longer matches the website. Correct it in the spreadsheet or in `awards.json`.

### Do not run `build-draft.mjs` again

`scripts/build-draft.mjs` made the first draft of the data. Running it with `--force` erases every correction made since.

## Reading the data

- **`unknown`** means Hamilton's pages don't say. It never means "no restriction".
- **`unclear`** means a page says something we couldn't interpret with confidence.
- **`conflict`** means two statements on Hamilton's pages disagree.
- **`deadline`** holds only dates printed with a year. Timing such as "Mid-February" is in `other_dates`.
- **`campus-intent-to-apply`** is an early campus step, not the final application deadline.
- **`sources`** holds the exact wording behind a value and the page it came from.
- **`after_award`** marks what a winner has to do afterwards, such as an internship, so it isn't shown as something needed to apply. These are our reading of Hamilton's wording.
- **`private_check`** marks topics the tool must never ask about, such as Pell Grants or ancestry.
- **`plan`** marks a requirement about what a student intends to do. A requirement without it is a fact we don't ask about, so the award goes to "Worth checking".
- **`purpose_tags`** are our own labels, not Hamilton's.
- **`off_list`** marks a Hamilton award that has its own page but is not on the Award Opportunities list. Its page is named in `scripts/lib.mjs`.
- **`verified_by_melissa`** is false until the fellowships office has checked that award.

## Rules to keep

- Use only Hamilton's pages or the fellowships office's corrections. Never fill a gap from memory or an outside site. The one exception is a deadline Hamilton doesn't list: it may come from the award's own site, or its administrator's, with a source marked `"from": "official-site"` and the date it was checked. Recheck these each cycle, because `npm run check` can't.
- Never tell a student they are definitely eligible.
- Decide eligibility with ordinary code, not AI.
- The AI never writes text students see. It picks filters and awards, and our code shows the facts from the award data.
- Send the AI only what a student types in an AI box. Never send questionnaire answers.
- Store no student or visitor data. If that, the hosting or the AI ever changes, update the privacy page (`privacyView` in `site/app.js`) first.
- Don't launch until the fellowships office has checked the data and HamApps has approved it.
