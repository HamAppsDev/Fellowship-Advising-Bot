# Switching on the AI help

For the person who owns the AWS account. The site works fully without this. Nothing here has been done yet, and the real AI model has never been called.

## Before you start

- Questions 1 and 2 in [QUESTIONS.md](../QUESTIONS.md) need full answers, including the monthly limit.
- The Phase 4 accuracy check has to pass with the real model before students use it.
- You need the AWS CLI, version 2.42.0 or later, signed in to the right account.

## What gets created

| Piece | What it does |
|---|---|
| Bedrock project | Holds the "keep nothing" setting for this tool only |
| Lambda function with its own web address | Receives the typed text and asks the model. It has no permission to write logs. At most two copies run at once |
| Role | Can call one model (Nova Lite) in that one project, and read the settings and usage counts it checks |
| Budget | Emails you at 50% and 90%, and blocks the AI at 100% |

There is no database, and our code stores nothing. To know what has been spent, the function reads the request and token counts that Amazon keeps automatically. They contain no text and nothing about visitors.

None of this changes settings that other HamApps projects use. It does set aside two of the account's Lambda "concurrency" slots, out of the pool hamapps.dev also uses. That also keeps heavy AI use from slowing hamapps.dev. AWS requires 100 slots to stay unreserved, so on a new account with a small quota, step 4 can fail until AWS raises it.

## Steps

**1. Work in one Region.** Use `us-east-2` for everything, because the HamApps AWS account blocks Bedrock in `us-east-1`. Nova Lite runs there directly, so requests are not passed to other Regions. Nova Micro does not: in `us-east-2` it only works through cross-Region routing, which this tool does not allow.

**2. Create the project with data retention set to `none`:**

```
aws bedrock create-project --name fellowship-finder --data-retention mode=none --region us-east-2
```

Keep the ID it returns, which starts with `proj_`. Check the setting. It must say `none`, because `inherit` is not enough:

```
aws bedrock get-project --project-identifier proj_XXXX --region us-east-2
```

**3. Run the pre-launch check.** It reads the settings, then sends one harmless test question. It changes nothing.

```
node scripts/ai-preflight.mjs proj_XXXX
```

If it says the model does not work under `none`, stop. Do not loosen the setting. If it says invocation logging is on, stop and find out who uses it, because it would save student text.

**About 10 minutes later,** confirm that Amazon counted the question. The spending limit depends on these counts, so do not switch the AI on until this passes:

```
node scripts/ai-preflight.mjs proj_XXXX --usage
```

**4. Deploy with the AI still off.** Replace the capitalized parts. The bucket is any private S3 bucket you own in `us-east-2`; it holds only the code.

```
npm run build:server
aws cloudformation package --template-file infra/template.yaml --s3-bucket YOUR-BUCKET --output-template-file build/packaged.yaml --region us-east-2
aws cloudformation deploy --template-file build/packaged.yaml --stack-name fellowship-finder-ai --capabilities CAPABILITY_IAM --region us-east-2 --parameter-overrides BedrockProjectId=proj_XXXX MonthlyLimitUsd=DOLLARS AlertEmail=YOU@EXAMPLE.COM SiteOrigin=https://hamapps.dev AiEnabled=false
```

**5. Switch it on**, once the accuracy check has passed. Run the deploy command again with `AiEnabled=true`. Then rebuild the site with the `FunctionUrl` shown in the stack's outputs. In PowerShell:

```
$env:AI_ENDPOINT = "https://THE-FUNCTION-URL/"; npm run build
```

## Switching it off

- **Yourself:** in the AWS Lambda console, set `AI_ENABLED` to `false`, or deploy again with `AiEnabled=false`. The boxes disappear the next time someone loads the page.
- **Automatically:** the AI goes off if any of these happens:
  - The project's retention is no longer `none`, or invocation logging is turned on. The function rechecks every minute.
  - The estimated cost reaches the monthly limit, or the day's request limit is reached. Amazon's counts lag a little, so spending could pass the limit slightly. We expect less than a dollar, but AWS does not publish the delay.
  - The usage counts cannot be read.
  - AWS billing reaches the monthly limit. This is a backup, because billing data can be hours late. It counts all Bedrock spending in the account, including other projects.

The counts cover all use of Nova Lite in the account in `us-east-2`. If another HamApps project uses the same model there, this tool's AI will stop sooner.

If the billing backup triggers, detach the `StopPolicy` from the function's role to allow the AI again.

## What it costs

A question should cost about $0.0006, or roughly 60 cents per 1,000 questions. This is an estimate from the prompt length and AWS's December 23, 2026 prices ($0.06 per million input tokens and $0.24 per million output tokens). If prices or the model change, update `server/config.js`.

## Changing the model

Change `DEFAULT_MODEL` in `server/config.js` and the model name in `infra/template.yaml`. Run steps 3 and 4 and the accuracy check again.

AWS lists Nova Lite and Nova Micro as active, but its earliest retirement date for both has already passed. AWS says it gives at least six months' notice.

## What AWS says about keeping data

Read on December 25, 2026. Check again before launch, because the privacy page depends on it.

- Under `none`, Bedrock does not write inputs or outputs to durable storage or share them with the model provider. The stated exception is content that automated systems flag as possible child sexual abuse material. ([Data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html))
- AWS lists the models whose inputs and outputs it stores for abuse detection. Nova is not on that list. ([Abuse detection](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html))
- AWS does not publish which retention settings each Nova model accepts, so step 3 is the real test.
- Projects on this endpoint are a preview feature and could change. ([Projects](https://docs.aws.amazon.com/bedrock/latest/userguide/projects.html))
- Invocation logging is off unless someone turns it on, and it applies to the whole account in a Region. ([Invocation logging](https://docs.aws.amazon.com/bedrock/latest/userguide/model-invocation-logging.html))
