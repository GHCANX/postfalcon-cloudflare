---
title: "How to Post to YouTube from Claude"
slug: post-to-youtube-from-claude
description: "Let Claude write and schedule YouTube posts for you: connect YouTube to Postfalcon, add the Postfalcon connector in Claude, and ask. What YouTube needs, what it refuses, and prompts that work."
date: 2026-12-21
author: nathan
tags: ["Claude", "YouTube"]
group: "Post from Claude"
order: 5
heroGradient: ["#FF0000", "#7a0000"]
---

Claude can write a good YouTube post. With the Postfalcon connector it can also put it there:
you ask, and the post is scheduled (or saved as a draft) on your YouTube account. This works
for YouTube uploads (videos and Shorts) with a title, description, visibility and made-for-kids setting.

This page covers the YouTube-specific parts. The general setup is in
[how to post to social media from Claude](/blog/post-to-social-media-from-claude).

## What you need

- **Claude**, on claude.ai, the desktop app or Claude Code.
- A **YouTube channel** on a Google account.
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect YouTube to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on YouTube.
2. Choose the Google account that owns the channel and approve.

## Step 2: add Postfalcon to Claude

1. In Claude, open **Settings → Connectors** and click **Add custom connector**.
2. Name it `Postfalcon`, paste `https://postfalcon.co/mcp`, and click **Add**, then **Connect**.
3. Log in to Postfalcon if asked and click **Allow**.

Claude never sees your Postfalcon password or your YouTube login. In Claude Code, run
`claude mcp add --transport http postfalcon https://postfalcon.co/mcp` and then `/mcp` to log in.

## Step 3: ask Claude to post

Start a chat with the Postfalcon connector switched on and ask "which accounts can you post to?"
to check it sees your YouTube account. Then ask for posts in plain words:

> Upload this video to YouTube on Thursday at 9am, public, titled "How we plan a week of posts in 10 minutes", with a description and chapter list from these notes: [link] [notes]

> Post this clip as a YouTube Short tomorrow at noon, public, not made for kids: [Drive link]

> Upload this as an unlisted video so I can send the link to a client: [link]

Claude asks before it creates, changes or deletes anything, so you see each post first. If you
want to read them in the calendar before anything goes out, ask for **drafts**.

**Images and video:** give Claude a link to the file, such as an image on your website or a
Google Drive or Dropbox file shared with "anyone with the link". Postfalcon downloads it and
attaches it. A photo pasted into the chat can't be passed on, because Claude has no link for it.

## What YouTube accepts

- Every YouTube post needs one video. A vertical video under three minutes shows up as a Short.
- The **title** is up to 100 characters. If you don't give one, the start of the post text is used. The post text becomes the **description** (up to 5,000 bytes; YouTube refuses the characters `<` and `>`).
- Visibility is **public, unlisted or private**. With none chosen, Postfalcon uploads as **private**, so nothing goes live by mistake.
- You can mark a video as **made for kids**, which YouTube requires you to declare.
- **Custom thumbnail:** give a link to an image as well as the video and it becomes the thumbnail (resized to 1280×720). YouTube only allows this on phone-verified channels; otherwise the video still goes out with YouTube's automatic thumbnail.

## If something goes wrong

A post that fails shows in red on the calendar with YouTube's own error message, and you can
retry it with one click once it's fixed. The common ones:

**The video uploaded but nobody can see it**
It was uploaded as private because no visibility was chosen. Set it to public in YouTube Studio, and say "public" next time.

**Upload failed with a title or description error**
Keep the title under 100 characters and remove any `<` or `>` from the description.

More causes are in [why did my scheduled post fail?](/blog/why-did-my-scheduled-post-fail)

## Post to more than YouTube

The same chat can post to several accounts at once: "post this to YouTube and LinkedIn" gives
you one post per account, each with its own text if you ask for it. Guides for the others:
[Instagram](/guides/post-to-instagram-from-claude), [Facebook](/guides/post-to-facebook-from-claude), [LinkedIn](/guides/post-to-linkedin-from-claude), [TikTok](/guides/post-to-tiktok-from-claude), [Threads](/guides/post-to-threads-from-claude), [Pinterest](/guides/post-to-pinterest-from-claude), [Bluesky](/guides/post-to-bluesky-from-claude), [Mastodon](/guides/post-to-mastodon-from-claude), [Telegram](/guides/post-to-telegram-from-claude). Prefer automations to chat? See
[how to post to YouTube from n8n](/blog/upload-videos-to-youtube-and-tiktok-from-n8n).
