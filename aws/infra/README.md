# aws/infra: the NextKin demo on AWS

The AWS CDK app. Today it holds one stack, `NextkinDemo`: a single-account environment for
internal testing and client demos, running `APP_ENV=dev` in account `962942593570`, us-east-1.
The decisions behind it are in `toreview.md` §133. It is **not** staging: the local stand-ins it
runs are refused by config in staging and production (rule L3).

## What it creates

| Piece | Demo choice | Production (aws/architecture.md) |
|---|---|---|
| Front door | CloudFront on its `*.cloudfront.net` domain (HTTPS), load balancer accepts only CloudFront's secret header | Own domain, WAF, internal ALB |
| Compute | ECS Fargate x86_64: 2 × `web` (0.5 vCPU / 1 GB), `worker` (1 / 2 GB, Spot) | Graviton, 2–8 web tasks |
| Network | Public subnets, no NAT; security groups admit only the load balancer | Private subnets + NAT |
| Database | Aurora PostgreSQL 17 Serverless v2, 0.5–4 ACU, 7-day backups, deletion protection | 1–8 ACU, no scale-to-zero |
| Cache | Valkey container (`support` task), no persistence | ElastiCache Serverless |
| Email | Mailpit container (catches mail, sends nothing) | SES |
| Malware scan | ClamAV task (1 vCPU / 4 GB, Spot) | GuardDuty Malware Protection |
| AI | OpenRouter (`LLM_ROUTE=openrouter`) | Claude Platform on AWS → Bedrock |
| Sign-in | The local identity provider | Cognito |
| Storage, queues | 4 S3 buckets (S3-managed keys), 3 SQS FIFO queues + DLQs | KMS, Object Lock, replication |

Images are built from `docker/Dockerfile` on your machine and pushed to the CDK's ECR repository
on every deploy. Versions come from `docker/versions.env`.

**Cost:** the bill was $166 in November 2026 (before credits, which are now used up); the second web
task and the alarms add roughly $20–25 a month (toreview §309). Pausing (`task pause`) stops Fargate and
its public IPs, but the load balancer, secrets and the database's 0.5 ACU floor (~$44) keep billing.

## Before you start

- **Docker Desktop is running.** The deploy builds three images.
- **The CLI is signed in to NextKin:** `aws login --profile nextkin --region us-east-1`. The app
  refuses any other account, because `default` belongs to another client.

## First deploy

From the repository root:

```bash
# Once per account and region: the CDK's own bucket, ECR repository and roles.
pnpm --filter @nextkin/infra cdk bootstrap aws://962942593570/us-east-1 --profile nextkin

# The stack. The first run takes 20–30 minutes (Aurora, CloudFront, image builds).
pnpm --filter @nextkin/infra cdk deploy --profile nextkin

# The database, in this order: roles (once), schema, reference data.
pnpm --filter @nextkin/infra task db-roles
pnpm --filter @nextkin/infra task migrate
pnpm --filter @nextkin/infra task seed-reference
```

Then put the real OpenRouter key in. It replaces a generated placeholder, and the services
re-read secrets only when tasks start:

```bash
aws secretsmanager put-secret-value --secret-id nextkin-demo/openrouter-api-key \
  --secret-string "<the key>" --profile nextkin --region us-east-1
aws ecs update-service --cluster <ClusterName> --service nextkin-demo-web --force-new-deployment --profile nextkin --region us-east-1
aws ecs update-service --cluster <ClusterName> --service nextkin-demo-worker --force-new-deployment --profile nextkin --region us-east-1
```

The deploy prints `AppUrl` and `ClusterName`. Check it with `curl <AppUrl>/api/v1/health/deep`.

## Signing in

The seed creates the same accounts as a laptop (`free@`, `pro@`, `admin@`, `curator@`,
`support@nextkin.test` and the two George Smith personas), but with **this environment's own
password and staff TOTP secret**, never the repository's published ones:

```bash
aws secretsmanager get-secret-value --secret-id nextkin-demo/seed-password --query SecretString --output text --profile nextkin --region us-east-1
aws secretsmanager get-secret-value --secret-id nextkin-demo/seed-totp-secret --query SecretString --output text --profile nextkin --region us-east-1
```

Emails (sign-up codes, password resets) land in Mailpit inside the VPC and are not delivered.
Use the seeded accounts until SES is connected.

**Web and mobile both use the API.** Web signs in on its designed `/sign-in` screen; a signed-out
visit to any app page is redirected there before it renders, and an expired session lands there
too. Eight web methods still answer from fixtures (notifications and three generation starts;
`DEMO.allowedMockFallbacks` in `src/settings.ts`). Mobile (Expo Go) needs `EXPO_PUBLIC_DATA_SOURCE=http` and
`EXPO_PUBLIC_API_BASE_URL` set to `AppUrl` in `apps/mobile/.env.local`. To deploy web on the mock
fixtures instead, add `-c webDataSource=mock`.

## The app's own address: app.nextkin.ai

`nextkin.ai` stays on Namecheap's DNS (with its email forwarding). Only `app.nextkin.ai` is
delegated to a Route 53 zone the stack owns (toreview §165). Two settings in `cdk.json` drive it:
`appDomain` (the name) and `appDomainLive` (phase 2). Keep both there; removing `appDomain`
deletes the zone and breaks the delegation.

1. **Phase 1** (`appDomainLive: false`): deploy. The stack outputs `DomainNameServers`.
2. **At Namecheap** → Domain List → nextkin.ai → Advanced DNS: delete any record whose host is
   `app`, then add four **NS** records, host `app`, one per nameserver from the output (no trailing
   dot needed). Check: `nslookup -type=NS app.nextkin.ai 8.8.8.8` lists the four.
3. **Phase 2**: set `appDomainLive` to `true` in `cdk.json` and deploy. ACM validates the
   certificate in the zone (a few minutes), CloudFront answers at `app.nextkin.ai`, and the app's
   origin moves there. The old `cloudfront.net` address stays trusted (`APP_EXTRA_ORIGINS`, S3 CORS).

To roll back: `appDomainLive: false` and deploy; then the NS records at Namecheap can go.

## Staff sign-in (admin portal)

Staff accounts are the server's own, never Clerk's: a password and an authenticator, with the
authenticator secret sealed under the generated `nextkin-demo/staff-totp-key` secret. Don't rotate
that secret casually: a new key voids every enrolled authenticator, and each staff member sets
theirs up again after a Super Admin resets their sign-in. Invite everyone else from Staff & roles.

## Day to day

| Task | Command |
|---|---|
| Redeploy after code changes | `pnpm --filter @nextkin/infra cdk deploy --profile nextkin` |
| New migrations | Deploy, then `pnpm --filter @nextkin/infra task migrate` |
| First Super Admin of the admin portal | `pnpm --filter @nextkin/infra task staff-create --email you@company.com --name Your_Name` prints a temporary password once (also in the `seed` log); sign in at `/admin/sign-in`, set up an authenticator, choose your own password (toreview §171.13) |
| New prompt or routing versions | Deploy, then `pnpm --filter @nextkin/infra task seed-reference` (leaves every account alone; the full seed is refused here, because it replaces accounts) |
| Logs (Git Bash: prefix `MSYS_NO_PATHCONV=1`) | `aws logs tail /nextkin-demo/web --follow --profile nextkin --region us-east-1` (also `worker`, `clamav`, `valkey`, `migrate`, `seed`) |
| A shell in a task | `aws ecs execute-command --cluster <ClusterName> --task <id> --container web --interactive --command sh --profile nextkin --region us-east-1` |
| **Pause between demos** | `pnpm --filter @nextkin/infra task pause` (every service to 0) |
| Resume before a demo | `pnpm --filter @nextkin/infra task resume` (2–4 min; ClamAV needs a few more for uploads) |
| Tear down | `pnpm --filter @nextkin/infra cdk destroy --profile nextkin`. The buckets are kept and the database leaves a final snapshot |

## Alarms

`src/alarms.ts` emails when any service is down (web, worker, cache, virus scanner, typesetter, link
reader), requests fail, a job waits 15 minutes or lands in a dead-letter queue, the database nears its
ceiling, the AI provider refuses the key, the daily AI limit (`AI_DAILY_CAP_USD`, shared by all users)
passes 80% or runs out, a Stripe event cannot be applied, or a deletion fails. Set the address once, then click the link in the
confirmation email; later deploys remember it:

```bash
pnpm --filter @nextkin/infra cdk deploy --profile nextkin --parameters AlarmEmail=<address>
```

**"AI refused" means the OpenRouter key expired, was revoked or ran out of credit.** Put a new one in the
`nextkin-demo/openrouter-api-key` secret, then `--force-new-deployment` on web and worker only.
Restarting `support` signs everyone out.

**Tearing down** needs the database's deletion protection turned off first.

## Email

`src/email.ts` sends through Amazon SES as `no-reply@app.nextkin.ai` (toreview §311). The app sends two
emails: a Help message to `support@nextkin.ai` (Reply goes to the person who wrote it) and the Pro
cancellation. Clerk sends the sign-up and password codes itself.

Until Amazon grants production access, SES delivers only to verified addresses. To see where it stands:

```bash
aws sesv2 get-account --profile nextkin --region us-east-1 --query ProductionAccessEnabled
```

The `email-bounces` and `email-complaints` alarms go off just before Amazon's own limits. `email-failed`
means a message was refused before it was sent; a support message is still kept in the database.

## The landing page on nextkin.ai

`nextkin.ai` and `www.nextkin.ai` serve the landing page from a second CloudFront distribution
(`LandingCdn`); the domain's DNS stays at Namecheap. The steps, the certificate and the two Claude in
Chrome prompts for Namecheap are in [`landing-domain.md`](landing-domain.md). Context keys:
`landingDomains` (comma-separated) and `landingCertificateArn` (an ISSUED us-east-1 certificate).

## Sign-up through Clerk (toreview §169)

Off until `clerkPublishableKey` is set. To turn it on:

1. Create the secret with the real key **before** deploying (never a placeholder: the server
   refuses one and the rollout stalls):
   `aws secretsmanager create-secret --name nextkin-demo/clerk-secret-key --secret-string sk_test_… --profile nextkin --region us-east-1`
2. Add `"clerkPublishableKey": "pk_test_…"` to `context` in `cdk.json` (it is public).
3. `pnpm --filter @nextkin/infra cdk deploy --profile nextkin`. The web image is rebuilt with the
   key, and web and worker switch to `IDENTITY_ADAPTER=clerk`.
4. In the Clerk Dashboard, allow the demo's origins if asked (https://app.nextkin.ai).

To change the key later: `put-secret-value` on the same secret, then `--force-new-deployment` on
web and worker. To turn Clerk off: remove `clerkPublishableKey` and deploy.

### Email changes made in Clerk (toreview §322)

People change their email, password and two-factor in Clerk's own window (web) or through Clerk (app).
The email reaches NextKin when they sign in or finish the change; this webhook covers the rest.

1. Clerk Dashboard → Configure → Webhooks → Add endpoint: `https://app.nextkin.ai/api/v1/auth/clerk/webhook`,
   event `user.updated` only. Copy its signing secret (`whsec_…`).
2. `aws secretsmanager create-secret --name nextkin-demo/clerk-webhook-signing --secret-string whsec_… --profile nextkin --region us-east-1`
3. Add `"clerkWebhook": true` to `context` in `cdk.json` and deploy.
4. Clerk Dashboard → Configure → User & authentication: turn off "Allow users to delete their accounts".
   Accounts are deleted in NextKin, which deletes the Clerk one too. Turn on Authenticator application
   (two-factor), or the window offers none.

### Deleting analytics with an account (toreview §322)

1. PostHog → Settings → Personal API keys: a key with **Person: write** for this project only.
2. `aws secretsmanager create-secret --name nextkin-demo/posthog-erase-key --secret-string phx_… --profile nextkin --region us-east-1`
3. Add `"posthogProjectId": "<number>"` (PostHog → Settings → Project) to `context` in `cdk.json` and deploy.

Until then the daily purge logs `privacy.analytics_kept` and deletes everything else.

### Moving to Clerk's production instance (Google sign-in, toreview §263)

The demo runs `APP_ENV=dev`, so a `sk_live_` key is accepted. The page CSP reads the Clerk frontend
host from the publishable key, so `clerk.nextkin.ai` needs no change.

1. **Google Cloud Console:**
   - Create an OAuth consent screen: External, app name NextKin, authorised domain `nextkin.ai`.
     Keep it in Testing with listed test users until there is a privacy-policy page.
   - Create an OAuth client of type Web application.
2. **Clerk Dashboard:**
   - Create the production instance for `nextkin.ai`.
   - SSO connections → Google → custom credentials: paste the client id and secret, and copy
     Clerk's redirect URI into the Google client.
   - Native applications: allowlist `nextkin://sso-callback`.
3. **Namecheap:** add the CNAME records Clerk lists, and wait until Clerk shows them verified.
4. **Deploy the server first:** the build that links accounts by verified email (every Clerk user
   id changes with the new instance).
5. **Swap the keys and deploy:**
   - `aws secretsmanager put-secret-value --secret-id nextkin-demo/clerk-secret-key --secret-string sk_live_… --profile nextkin --region us-east-1`
   - Set `clerkPublishableKey` to `pk_live_…`, then `cdk deploy`.
6. **Mobile:** put the same `pk_live_…` in `apps/mobile/eas.json` → `staging`, and rebuild.


## Billing through Stripe (X-13, toreview §301)

Off until `"stripe": true` is in `cdk.json` → `context`. Until then the demo runs the fake gateway and
its test checkout page. With it on, web and worker run `PAYMENT_ADAPTER=stripe` against whichever
key the secret holds: `sk_test_…` charges nothing, `sk_live_…` charges real cards.

1. **Stripe Dashboard:**
   - **Stripe Tax:** set the origin address and add the registrations you collect in. Until that is
     done, also add `"stripeAutomaticTax": false` to `context`, or Stripe refuses every checkout.
   - **Payment methods:** cards (Visa, Mastercard, Amex: the brands Settings can show).
   - **Branding** (Settings → Branding): the icon and colour shown on the hosted checkout page.
   - **Public details:** the statement descriptor and the support email.
2. **Make the webhook endpoint** from a terminal, with the secret key in the environment (not in
   `.env`). It is pinned to the API version the server reads, and subscribed to the events it handles:
   ```powershell
   $env:STRIPE_SECRET_KEY = 'sk_live_…'; pnpm --filter @nextkin/server stripe:webhook https://app.nextkin.ai
   ```
   It prints the signing secret (`whsec_…`). Never make the endpoint by hand in the Dashboard: one
   on the account's newer API version sends invoices the server reads with less (no payment id, so
   the 14-day withdrawal cannot refund).
3. **Create both secrets before deploying**, never as placeholders (the rollout stalls):
   - `aws secretsmanager create-secret --name nextkin-demo/stripe-secret-key --secret-string sk_live_… --profile nextkin --region us-east-1`
   - `aws secretsmanager create-secret --name nextkin-demo/stripe-webhook-secret --secret-string whsec_… --profile nextkin --region us-east-1`
4. Add `"stripe": true` and `"stripeWebhookSecretArn"` to `context`, then
   `pnpm --filter @nextkin/infra cdk deploy --profile nextkin`. The ARN comes from
   `aws secretsmanager describe-secret --secret-id nextkin-demo/stripe-webhook-secret --query ARN --output text --profile nextkin --region us-east-1`.
   It must be the full ARN, because the name ends in "-secret": a hyphen and six characters, which
   Secrets Manager mistakes for the random suffix. A by-name reference fails with AccessDenied, and
   the deploy rolls back.
5. **Check it:** buy Pro on https://app.nextkin.ai/upgrade with a real card. Then:
   - Settings shows the plan, the renewal date, the card, and the invoice.
   - In Stripe → Webhooks → the endpoint, every event answered 200.
   - Use the 14-day withdrawal to get the money back. It refunds in Stripe, and the invoice shows as
     refunded.

To change a key later, run `put-secret-value` on the same secret, then `--force-new-deployment` on
web and worker. To turn Stripe off, remove `"stripe"` and deploy. Existing subscribers then stop
receiving updates until it is back on. Stripe retries a webhook for three days.
