# Cost and deployment

Budget: ₹0 a month. Figures are from the AWS pages read on 2026-12-24.

## Amplify Basic plan ($0)

| Allowance                                                       | When it runs out                                               |
| --------------------------------------------------------------- | -------------------------------------------------------------- |
| 5 vCPU-hours and 400 GB-hours a month, builds and server shared | Server code stops and builds are blocked until the month resets |
| 100 backend compute hours (BCU) per backend a month             | The backend pauses                                             |
| 1 GB per database                                               | The backend pauses                                             |
| 1 million requests and 100 GB transfer a month                  | The website stops                                              |
| 2 environments per app, 2 backends                              | More cannot be created                                         |

There is no overage billing on Basic: it stops instead of charging. It also:

- pauses the backend after **7 days without use**, and a visit does not wake it;
- **cannot restore a database backup.**

## Why "₹0" needs care

- **A free AWS account closes after 6 months**, or when its credits run out. To
  keep an app running it must become a paid account, which can be billed.
- **CloudWatch logs are billed separately** above 5 GB a month. Lambda and its
  scheduler are also outside the Amplify plan; Lambda lists 1 million free
  requests a month.
- Next.js builds spend the same 5 vCPU-hours that serve the API. Build cost has to
  be measured on the first preview.

| Item                              | Expected monthly cost                    |
| --------------------------------- | ---------------------------------------- |
| Amplify Basic                     | ₹0                                       |
| CloudWatch logs under 5 GB        | ₹0                                       |
| Clerk, GitHub Actions, OpenRouter | ₹0 on the free plans in use today        |
| **Total**                         | **₹0, only while usage stays under every limit** |

Nothing here has been provisioned. Do not enable a paid plan, S3, Bedrock or a
custom web firewall.

## Compared with today

Supabase Free also pauses after 7 days and has no backups, so moving does not fix
either problem. It does give one provider, a database in the same place as the API,
and no stored database password.

## Deploying today

Pushing `feat/figma-frontend` deploys production on Vercel, and both Render
services follow the same branch. See `docs/45_DEPLOYMENT.md`.
