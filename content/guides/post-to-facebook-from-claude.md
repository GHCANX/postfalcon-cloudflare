---
title: "How to Post to Facebook from Claude"
slug: post-to-facebook-from-claude
description: "Let Claude write and schedule Facebook posts for you: connect a Facebook Page to Postfalcon, add the Postfalcon connector in Claude, and ask. What Facebook needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "Facebook"]
group: "Post from Claude"
order: 2
heroGradient: ["#1877F2", "#0b3d91"]
---

Claude can write a good Facebook post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your Facebook account. This works
for Facebook Page posts: text, links, one or more photos (with alt text), or a video.

This page covers the Facebook-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **Facebook Page** you manage. Facebook only lets apps post to Pages, not to personal profiles, so this is the same for every scheduler.
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect Facebook to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on Facebook.
2. Log in with Facebook and tick the Pages you want to post to. Each Page becomes its own account in Postfalcon.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your Facebook login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your Facebook account. Then ask for posts in plain words:

> Write a Facebook post for our Page announcing the new opening hours (Mon–Fri 7am–3pm) and schedule it for tomorrow at 8am.

> Post these three photos to our Facebook Page on Saturday at 10am with a short caption about the market stall: [Drive links]. 

> Turn this blog post into a friendly Facebook post with the link at the end and save it as a draft: [link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What Facebook accepts

- Text can be very long (Facebook allows about 63,000 characters), but the first two lines are what people see before "See more".
- Several photos go out as one post with all of them attached. Alt text set for a photo (in the composer or the n8n node) is passed on to Facebook.
- A post with a video goes out as a video post. Facebook doesn't mix a video with photos in one feed post, so attach one video on its own.
- Links in the text get Facebook's normal link preview when there are no photos.

## If something goes wrong

A post that fails shows in red on the calendar with Facebook's own error message, and you can
retry it with one click once it's fixed. The common ones:

**My Page isn't listed after connecting**
Facebook only shows Pages you ticked in its login window. Click Connect again and tick the missing Page in Facebook's window. You also need to be an admin of the Page (or have full control in Business Suite).

**Posts started failing after weeks of working**
Changing your Facebook password, removing the app in Facebook's settings, or losing admin rights on the Page cancels the connection. Postfalcon marks the account **Reconnect** and emails you; click it and log in again.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than Facebook

The same chat can post to several accounts at once: "post this to Facebook and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [YouTube](/guides/post-to-youtube-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to Facebook from n8n](/guides/post-to-facebook-from-n8n).
