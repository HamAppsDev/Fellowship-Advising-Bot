# Switching on the AI help

For the person who owns the AWS account. The site works fully without this. As of January 1, 2027, all the steps are done and the AI is on for the preview site. Follow them again to move it to another address.

## Before you start

- The accuracy check has to be good enough, with the real model, before students use it (see below).
- You need the AWS CLI, version 2.42.0 or later, signed in to the right account.

## What gets created

| Piece | What it does |
|---|---|
| Bedrock project | Holds the "keep nothing" setting for this tool only |
| Lambda function with its own web address | Receives the typed text and asks the model. It has no permission to write logs. At most two copies run at once |
| Role | Can call one model (gpt-oss-120b) in that one project, and read the settings and usage counts it checks |
| Budget | Emails you at 50% and 90%, and blocks the AI at 100% |

There is no database, and our code stores nothing. To know what has been spent, the function reads the request and token counts that Amazon keeps automatically. They contain no text and nothing about visitors.

None of this changes settings that other HamApps projects use. It does set aside two of the account's Lambda "concurrency" slots, out of the pool hamapps.dev also uses. That also keeps heavy AI use from slowing hamapps.dev. AWS requires 100 slots to stay unreserved, so on a new account with a small quota, step 4 can fail until AWS raises it.

## Steps

**1. Work in one Region.** Use `us-east-2` for everything, because the HamApps AWS account blocks Bedrock in `us-east-1`. gpt-oss-120b runs there directly, so requests are not passed to other Regions.

**2. Create the project with data retention set to `none`.** Bedrock has two endpoints, and each keeps its own projects. This tool uses the newer one, `bedrock-mantle`. A project made with `aws bedrock create-project` belongs to the older one and will not work here. With [AWS credentials in your shell](https://docs.aws.amazon.com/cli/latest/reference/configure/export-credentials.html):

```
eval "$(aws configure export-credentials --format env)"
curl https://bedrock-mantle.us-east-2.api.aws/v1/organization/projects \
  --aws-sigv4 "aws:amz:us-east-2:bedrock-mantle" --user "$AWS_ACCESS_KEY_ID:$AWS_SECRET_ACCESS_KEY" \
  -H "x-amz-security-token: $AWS_SESSION_TOKEN" -H "content-type: application/json" \
  -d '{"name": "fellowship-finder", "data_retention": {"mode": "none"}}'
```

Keep the ID it returns, which starts with `proj_`. The reply must say `none`, because `inherit` is not enough. Step 3 checks this again.

**3. Run the pre-launch check.** It reads the settings, then sends one harmless test question. It changes nothing.

```
node scripts/ai-preflight.mjs proj_XXXX
```

If it says the model does not work under `none`, stop. Do not loosen the setting. If it says invocation logging is on, stop and find out who uses it, because it would save student text.

**About 10 minutes later,** confirm that Amazon counted the question. The spending limit depends on these counts, so do not switch the AI on until this passes:

```
node scripts/ai-preflight.mjs proj_XXXX --usage
```

**Then check accuracy.** This sends 52 made-up questions and compares the replies with answers written beforehand. It costs about 6 cents:

```
node scripts/ai-accuracy.mjs proj_XXXX
```

**4. Deploy with the AI still off.** Replace the capitalized parts. The bucket is any private S3 bucket you own in `us-east-2`; it holds only the code.

```
npm run build:server
aws cloudformation package --template-file infra/template.yaml --s3-bucket YOUR-BUCKET --output-template-file build/packaged.yaml --region us-east-2
aws cloudformation deploy --template-file build/packaged.yaml --stack-name fellowship-finder-ai --capabilities CAPABILITY_IAM --region us-east-2 --parameter-overrides BedrockProjectId=proj_XXXX MonthlyLimitUsd=DOLLARS AlertEmail=YOU@EXAMPLE.COM SiteOrigin=https://hamapps.dev AiEnabled=false
```

**5. Switch it on**, once the accuracy check has passed. Run the deploy command again with `AiEnabled=true`. Then give the site the `FunctionUrl` shown in the stack's outputs. For the preview, set it as the `AI_ENDPOINT` variable in the GitHub repository and run the deploy workflow again. To build it yourself, in PowerShell:

```
$env:AI_ENDPOINT = "https://THE-FUNCTION-URL/"; npm run build
```

## Switching it off

- **Yourself:** in the AWS Lambda console, set `AI_ENABLED` to `false`, or deploy again with `AiEnabled=false`. The boxes disappear the next time someone loads the page.
- **Automatically:** the AI goes off if any of these happens:
  - The project's retention is no longer `none`, or invocation logging is turned on. The function rechecks every minute.
  - The estimated cost reaches the monthly limit, or the day's request limit is reached. Amazon's counts lag a little, so spending could pass the limit slightly. We expect less than a dollar, but AWS does not publish the delay.
  - The usage counts cannot be read.
  - AWS billing reaches the monthly limit. This is a backup, because billing data can be hours late. It counts all Bedrock spending in the account, including other projects and anything AWS credits pay for.

The counts cover all use of gpt-oss-120b in the account in `us-east-2`. If another HamApps project uses the same model there, this tool's AI will stop sooner.

If the billing backup triggers, detach the `StopPolicy` from the function's role to allow the AI again.

## What it costs

A question costs about $0.0013, or roughly $1.30 per 1,000 questions, so $10 covers about 7,500 questions a month. This comes from real test requests (about 8,600 tokens each) and AWS's December 31, 2026 prices ($0.15 per million input tokens and $0.60 per million output tokens). If prices or the model change, update `server/config.js`.

## Accuracy so far

On December 31, 2026, three runs of the 52 questions scored 51, 49 and 47. Replies vary slightly from run to run.

- **Reliable so far:** in these runs it handled every essay, odds and made-up-award question as expected, and showed no award that isn't in the data.
- **Usual misses:** saying a fact is not in the data when a topic covers it, or not connecting "teaching English in Japan" with the JET program.
- **One to watch:** asked "What fellowships are there for sophomores?", it sometimes shows a few awards instead of pointing to the filters, which could look like the full list.
- **How the test was made:** the instructions were adjusted once, after a first run of 35 out of 40, and 12 more questions were added then. Two expected answers were later corrected, because the award data has no dollar amounts for Udall or Beinecke. The first two scores include that correction.

## Changing the model

Change `server/config.js` and the model name in `infra/template.yaml`. Run steps 3 and 4 and the accuracy check again. The model must be on the `bedrock-mantle` endpoint, open to this account, and allow `none`.

On December 31, 2026, this account could not use Nova Lite (its daily allowance was 0) or GPT-5.6 Luna (not available to the account, and it does not allow `none`).

## What AWS says about keeping data

Read on December 31, 2026. Check again before launch, because the privacy page depends on it.

- Under `none`, Bedrock does not write inputs or outputs to durable storage or share them with the model provider. The stated exception is content that automated systems flag as possible child sexual abuse material. ([Data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html))
- AWS lists the models whose inputs and outputs it stores for abuse detection. It says gpt-oss-120b is an exception to the storage that applies to other OpenAI models. ([Abuse detection](https://docs.aws.amazon.com/bedrock/latest/userguide/abuse-detection.html))
- AWS lists `none` as an allowed setting for gpt-oss-120b, and a test request under `none` worked. OpenAI does not receive the text: Amazon runs the model itself.
- Invocation logging is off unless someone turns it on, and it applies to the whole account in a Region. ([Invocation logging](https://docs.aws.amazon.com/bedrock/latest/userguide/model-invocation-logging.html))
