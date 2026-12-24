# Migration matrix

| Component               | From                            | To                                              | Change needed                                  | Risk   |
| ----------------------- | ------------------------------- | ----------------------------------------------- | ---------------------------------------------- | ------ |
| Web hosting             | Vercel                          | Amplify, static files behind Next.js            | New thin app; port rewrites and headers        | Medium |
| API                     | Render, Docker                  | Amplify server compute                          | Route adapter; no long-lived process           | High   |
| Reference database      | Deleted Render Postgres         | Amplify PostgreSQL, schema `reference`          | None: 20 of 20 migrations apply                | Low    |
| Student database        | Supabase                        | Amplify PostgreSQL, schema `public`             | Consolidated migration; `FORCE` row security   | High   |
| Student isolation       | `SET ROLE` + policies           | Forced policies on the verified claim           | `withUser`, startup safety check, tests        | High   |
| Sign-in                 | Clerk                           | Clerk                                           | None                                           | Low    |
| Old Supabase sign-in    | Web adapter                     | Removed after cutover                           | Delete once no build selects it                | Low    |
| Live updates            | Event stream + `LISTEN`         | Polling the stored inbox                        | Client hook and route                          | Low    |
| VTU monitor             | Manual command                  | Undecided: Lambda schedule or GitHub Actions    | Needs AWS access; not running today            | Medium |
| AI reader               | OpenRouter free models          | Unchanged                                       | 50 s limit; upload size check                  | Low    |
| Document storage        | None                            | None                                            | None                                           | None   |
| Android app             | Bundled build                   | Unchanged                                       | API address; new release                       | Medium |
| CI                      | GitHub Actions                  | GitHub Actions                                  | Add a deploy step after approval               | Low    |
| Secrets                 | Render and Vercel settings      | Amplify secrets, backend scope                  | Owner enters values                            | Medium |
