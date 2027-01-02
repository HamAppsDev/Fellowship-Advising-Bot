# Open questions

Fill in the blank "Answer:" lines whenever you can. Until then, the default applies.
This file is re-read at the start of every phase.

## 1. Which AWS services run hamapps.dev, and can we see its current setup and repository?
- **Blocks:** Phase 3
- **Default:** plan a static site plus one small server function.
- **Answer (2026-12-25):** AWS Lambda.
- **Still needed:** how visitors reach it (CloudFront, API Gateway or a Lambda function URL), which Region it is in, how it is deployed, and access to the repository or a description of it.

## 2. Who owns the AWS account and pays for Bedrock, and what monthly limit should apply?
- **Blocks:** turning on AI in Phase 3
- **Default:** keep the AI features off until this is set.
- **Answer (2026-12-25):** Brandon, owner of HamApps.
- **Answer (2026-12-30):** $10 a month, and turn the AI on.
- **Update (2026-12-31):** AWS gave this project no allowance for the first model, Nova Lite, so the tool now uses OpenAI's gpt-oss-120b on Amazon Bedrock. It passes the privacy check and is limited to $10 a month.
- **Answer (2027-01-01):** on for the preview site, after seeing the accuracy results.

## 3. Who is the privacy contact named on the site?
- **Blocks:** launch
- **Default:** leave a marked placeholder, and do not launch with it. The privacy page now shows one.
- **Answer:**

## 4. Who maintains the tool after the current HamApps team graduates?
- **Blocks:** the handoff guide in Phase 5
- **Default:** flag as unresolved in the handoff guide.
- **Answer:**

## 5. Has Melissa raised the tool with LITS or Communications?
- **Blocks:** links from hamilton.edu
- **Default:** do not add links from hamilton.edu until she has.
- **Answer:**

---

*Added at the end of Phase 1 (2026-12-25):*

## 6. Two awards are listed as "no nomination", but their own pages say Hamilton must nominate (German Academic Exchange Program and UNCF-Merck). Which is right?
- **For:** Melissa
- **Blocks:** launch
- **Default:** follow the award's own page and show "Nomination required".
- **Answer:**

## 7. Are 3.7 for Marshall's "A-" and 3.0 for St. Andrew's "solid B" the right GPA numbers?
- **For:** Melissa
- **Blocks:** launch
- **Default:** use them, but a GPA below the number gives "Worth checking", never "Likely not a match", until confirmed.
- **Found since:** Hamilton's Planning Ahead and FAQ pages say "the Marshall Scholarship requires a GPA of 3.7 or higher". St. Andrew's is still our own reading.
- **Answer:**

## 8. May students choose more than one citizenship answer?
- **Why:** a student who is a citizen of both the U.S. and Denmark could otherwise be told a Danish-citizens award is not a match.
- **Blocks:** Phase 2
- **Default:** yes, allow more than one.
- **Answer:**

## 9. Some award pages give timing without a year, such as "Mid-February". May the tool show it?
- **Blocks:** Phase 2
- **Default:** show it as "Hamilton's page says 'Mid-February' with no year. Check the official site." Never sort by it or add it to a calendar, and hide it where the page is clearly years old.
- **Answer:**

## 10. Some awards have two campus dates: intent to apply, then a full campus application. May the tool show both?
- **Why:** Udall is 2/3/27 then 2/17/27. Beinecke is 2/17/27 then 3/3/27. Your brief has room for one deadline.
- **Blocks:** Phase 2
- **Default:** show both, clearly labeled, and use the intent date for sorting.
- **Answer:**

---

*Added at the end of Phase 2 (2026-12-25):*

## 11. When Hamilton's page doesn't state a minimum GPA or a field, may an award still be "Looks like a fit"?
- **Why:** the pages give no GPA rule for 73 of 77 awards. If that alone meant "Worth checking", almost nothing would ever be a fit.
- **Blocks:** launch
- **Default:** yes, with a note on the award to check the official site. An unstated class year or citizenship rule still means "Worth checking".
- **Answer:**

## 12. Are our field groups for each concentration right?
- **Why:** they are our own rough grouping in `data/concentrations.json`. They can rule out only two awards, Goldwater and UNCF-Merck.
- **For:** Melissa
- **Blocks:** launch
- **Default:** use them.
- **Answer:**

---

*Added at the end of Phase 3 (2026-12-25):*

## 13. May the AI function keep a small counter in an AWS database table?
- **Why:** you decided on "no database" for student data. This table holds only the day or month, the number of AI requests and their estimated cost. Without it, only delayed billing data could stop overspending.
- **Blocks:** turning on AI
- **Default:** yes, for those numbers only.
- **Answer (2026-12-25):** No. The table was removed. The function reads the usage counts Amazon already keeps, and stores nothing.

## 14. Is 300 AI requests a day, for everyone combined, the right limit?
- **Why:** the site is public and does not record who is asking, so one person could use up the day's limit. At 300 every day, the AI would cost about $12 a month, so the $10 monthly limit would stop it first.
- **Blocks:** turning on AI
- **Default:** 300.
- **Answer (2026-12-25):** Not sure. Keeping 300 for now. The monthly limit is the main protection, and this number is easy to change.

---

*Added after the planning meeting (2026-12-30):*

## 15. Can U.S. permanent residents apply for Goldwater, and are the details we noted right?
- **Why:** Hamilton's pages give no citizenship or GPA rule. In the meeting we noted U.S. citizens, at least a 3.0 GPA, and two to four semesters of research as a plus.
- **For:** Melissa
- **Blocks:** launch
- **Default:** use those details, and show permanent residents "Worth checking".
- **Answer:**

## 16. Should the International Summer Research Fellowship be included?
- **Why:** it has its own page but is not on the Award Opportunities list. The preliminary form is due February 10, 2027.
- **For:** Melissa
- **Blocks:** launch
- **Default:** include it, for current sophomores and juniors.
- **Answer:**
