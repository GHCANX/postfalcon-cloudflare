---
title: "n8n Templates for Social Media Posting"
slug: n8n-templates
description: "Free n8n workflows you can import in one click: turn blog posts into AI-written social posts, schedule from a Google Sheets content calendar, and post to Instagram from a form. Each one uses Postfalcon to publish."
date: 2026-12-21
author: nathan
tags: ["n8n", "Templates"]
group: "Start here"
order: 1
heroGradient: ["#EA4B71", "#6d4dff"]
---

These are complete n8n workflows. Import one, connect your accounts, and it runs. Each publishes
through [Postfalcon](/), so the same workflow can post to Instagram, Facebook Pages, LinkedIn,
Threads, Bluesky, Mastodon, Telegram, Pinterest, YouTube and TikTok without a developer app for
any of them.

## How to import a template

1. Open the template's JSON file below and copy all of it (on GitHub, use the **Copy raw file**
   button).
2. In n8n, open a new workflow, click on the empty canvas and paste (**Ctrl+V** / **Cmd+V**). The
   nodes appear, already wired up.
3. Open each node with a warning and pick or create its credential. For Postfalcon, generate a
   token under **Settings → API access** in Postfalcon and paste it into a new Postfalcon
   credential.
4. Run it once with the Postfalcon node set to **Save as Draft**, check the post in Postfalcon's
   calendar, then switch the workflow on.

The workflows use the verified Postfalcon community node. On n8n Cloud it's available straight
away; on self-hosted n8n install `n8n-nodes-postfalcon` under **Settings → Community Nodes** if
it isn't there.

## Turn new blog posts into social media posts

**[rss-to-social-posts.json](https://github.com/postfalcon/n8n-nodes-postfalcon/blob/main/templates/rss-to-social-posts.json)**

Whenever your blog, or any RSS feed, publishes something new, AI writes two posts about it: a
short one for Bluesky, Mastodon, Threads and Telegram, and a longer one for LinkedIn and
Facebook. Both are scheduled for the next morning with the article link, and the short one
carries the article's image when the feed has one.

- **Nodes:** RSS trigger (checks hourly), settings, image lookup, an AI chain with a structured
  output parser (OpenAI by default; any chat model works), two Postfalcon nodes.
- **Settings you can change:** the hour to post, the tone, the short post's length (keep it under
  220 characters for Bluesky), and the long post's word count.
- **Cost:** a fraction of a cent of AI usage per article.

The full walkthrough is in [automate social media posting with n8n](/blog/automate-social-media-posting-with-n8n).

## Schedule posts from a Google Sheets content calendar

**[google-sheets-content-calendar.json](https://github.com/postfalcon/n8n-nodes-postfalcon/blob/main/templates/google-sheets-content-calendar.json)**
· [example sheet (CSV)](https://github.com/postfalcon/n8n-nodes-postfalcon/blob/main/templates/google-sheets-content-calendar.csv)

Plan posts in a spreadsheet: one row per post with a date, time, the accounts (by name, like
`bluesky, linkedin`, or `all`) and the text. Set a row's **Status** to `ready` and, within 15
minutes, the workflow schedules it in Postfalcon for that date and time and writes the result back
to the sheet.

- **Columns:** Date, Time, Accounts, Text, Status, Post IDs, Result. Import the CSV into a new
  Google Sheet to start with the right headers.
- **Errors come back to the sheet:** an unknown account name, a time that's already passed, or a
  refusal from the network is written to **Result** with Status `error`. Fix the row and set it
  back to `ready`.
- **Timezone:** set it in the workflow's settings node (an IANA name such as `America/New_York`),
  or leave it empty to use the workflow's timezone.

This one is good for teams: whoever plans the content only needs the spreadsheet.

## Post to Instagram from a form

**[instagram-from-a-form.json](https://github.com/postfalcon/n8n-nodes-postfalcon/blob/main/templates/instagram-from-a-form.json)**

An n8n form with a photo upload and a "what's it about" box. Submit it, AI writes a short
caption with three hashtags, and the photo is posted to Instagram straight away. Change the
Postfalcon node's **When** to **Schedule** or **Save as Draft** if you'd rather check it first,
and share the form link with anyone who should be able to post without your Instagram login.

The step-by-step guide, including what Instagram needs from your account first, is
[how to post to Instagram from n8n](/blog/post-to-instagram-from-n8n).

## Build your own

Every template is an ordinary workflow, so they're also a starting point. Swap the trigger (a new
Shopify product, a new YouTube video, a form, a schedule) and keep the Postfalcon node at the end.
Per-network details are in the [n8n guides](/guides/post-to-social-media-from-n8n), and the
[API docs](/api-docs) list everything the node can do through HTTP Request if you'd rather not use
a community node.
