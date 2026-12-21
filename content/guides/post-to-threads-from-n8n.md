---
title: "How to Post to Threads from n8n"
slug: post-to-threads-from-n8n
description: "Schedule Threads posts from any n8n workflow with the verified Postfalcon node: connect Threads, add the node, and map your text and media. What Threads needs and the errors to watch for."
date: 2026-12-21
author: nathan
tags: ["n8n", "Threads"]
group: "Post from n8n"
order: 6
heroGradient: ["#111111", "#555555"]
---

The Postfalcon node lets any n8n workflow publish or schedule Threads posts with text, an image, a video, or a carousel. A typical use: a new blog post or changelog entry becomes a short Threads post.

You don't need a Threads developer app or API keys: Postfalcon holds the connection, and n8n
talks to Postfalcon with one token.

## What you need

- **n8n**, Cloud or self-hosted.
- A **Threads account** (it's created from your Instagram account in the Threads app).
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect Threads to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on Threads.
2. Log in with Threads (Instagram credentials) and approve. That's it.

## Step 2: add the Postfalcon node to n8n

The Postfalcon node is a verified community node. On n8n Cloud, click **+** on the canvas and
search for **Postfalcon**. On self-hosted n8n you can also install it under **Settings →
Community Nodes → Install** with the package name `n8n-nodes-postfalcon`.

Then give it a credential:

1. In Postfalcon, open **Settings → API access** and click **Generate token**. Copy it (it's shown
   once).
2. In the node, choose **Create new credential**, paste the token, and set **Base URL** to
   `https://postfalcon.co` (or your own server).

## Step 3: set up the post

In the Postfalcon node choose **Post → Create**, then:

- **Account Names or IDs**: pick your Threads account. Pick several accounts to cross-post,
  one post per account.
- **Content**: the post text, usually an expression from an earlier node such as
  `{{ $json.title }} {{ $json.link }}`.
- **When**: **Publish Now**, **Schedule** (with **Scheduled For**), or **Save as Draft**.
- **Additional Fields → Media URLs** for images or video at public links (several can be separated
  by commas), or **Media Binary Fields** to attach files an earlier node downloaded. **Alt Texts**
  sets image descriptions.
- **Repeat** makes the post recur daily, weekly or monthly.

Run the node once with **Save as Draft** and check the post in Postfalcon's calendar before you
switch the workflow on.

## What Threads accepts

- Text is up to 500 characters. The composer shows a counter so you can see if a post written for LinkedIn is too long.
- Threads requires every image and video to be at a public web address it can fetch. Postfalcon serves your uploaded files for it, so you don't need to host them anywhere.
- Several files become a carousel.
- The connection uses a long-lived token that Postfalcon renews itself, so you shouldn't need to reconnect every couple of months the way some tools ask.

## If something goes wrong

The node returns the post with its status. A post that fails later, at its scheduled time, shows
in red on Postfalcon's calendar with Threads's error, and you can retry it there. If your
workflow needs to know, Team and Pro plans can send a webhook on every publish or failure.

**A post failed with "Timed out waiting for Threads"**
Threads processes media before it publishes, and large videos can take a while. Retry the post from the calendar; if it keeps failing, try a smaller or shorter video.

**My post was cut off**
Threads allows 500 characters. Ask Claude for a shorter version, or keep a separate short text for Threads in n8n.

## Templates and other networks

Ready-made workflows you can import are on the [n8n templates page](/guides/n8n-templates). For
the same thing from a chat instead of a workflow, see
[how to post to Threads from Claude](/guides/post-to-threads-from-claude). All networks:
[posting to social media from n8n](/guides/post-to-social-media-from-n8n).
