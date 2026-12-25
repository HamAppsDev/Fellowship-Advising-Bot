# Open questions

Fill in the blank "Answer:" lines whenever you can. Until then, the default applies.
This file is re-read at the start of every phase.

## 1. Which AWS services run hamapps.dev, and can Claude see its current setup and repository?
- **Blocks:** Phase 3
- **Default:** plan a static site plus one small server function.
- **Answer:**

## 2. Who owns the AWS account and pays for Bedrock, and what monthly limit should apply?
- **Blocks:** turning on AI in Phase 3
- **Default:** keep the AI features off until this is set.
- **Answer:**

## 3. Who is the privacy contact named on the site?
- **Blocks:** launch
- **Default:** leave a marked placeholder, and do not launch with it.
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
- **Default:** show nomination as "unclear, ask the fellowships office".
- **Answer:**

## 7. Are 3.7 for Marshall's "A-" and 3.0 for St. Andrew's "solid B" the right GPA numbers?
- **For:** Melissa
- **Blocks:** launch
- **Default:** use them, but a GPA below the number gives "Worth checking", never "Likely not a match", until confirmed.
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
