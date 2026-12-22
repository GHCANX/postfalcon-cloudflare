---
title: "How to Post to LinkedIn from n8n"
slug: post-to-linkedin-from-n8n
description: "Schedule LinkedIn posts from any n8n workflow with the verified Postfalcon node: connect LinkedIn, add the node, and map your text and media. What LinkedIn needs and the errors to watch for."
date: 2026-12-21
author: nathan
tags: ["n8n", "LinkedIn"]
group: "Post from n8n"
order: 3
heroGradient: ["#0A66C2", "#004182"]
---

The Postfalcon node lets any n8n workflow publish or schedule posts on your personal LinkedIn profile, with text, up to 20 images, or one video. A typical use: a new blog post, podcast episode or release becomes a LinkedIn post on your profile.

You don't need a LinkedIn developer app or API keys: Postfalcon holds the connection, and n8n
talks to Postfalcon with one token.

## What you need

- **n8n**, Cloud or self-hosted.
- A **LinkedIn account**. Postfalcon posts to your personal profile (where most people's reach is), not to a Company Page.
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect LinkedIn to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on LinkedIn.
2. Log in with LinkedIn and click **Allow**.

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

- **Account Names or IDs**: pick your LinkedIn account. Pick several accounts to cross-post,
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

## What LinkedIn accepts

- Text is up to 3,000 characters. The first two or three lines show before "see more", so put the point there.
- A post can carry **up to 20 images**, or **one video**, but not both. Images in formats LinkedIn won't take (WebP, HEIC) are converted to JPEG for you.
- Videos are uploaded in parts and LinkedIn processes them before the post goes live, so a video post can take a minute or two longer than a text one.
- LinkedIn connections expire after about 60 days and can't be renewed silently. When that happens Postfalcon marks the account **Reconnect** and emails you; one click and a LinkedIn login fixes it.

## If something goes wrong

The node returns the post with its status. A post that fails later, at its scheduled time, shows
in red on Postfalcon's calendar with LinkedIn's error, and you can retry it there. If your
workflow needs to know, Team and Pro plans can send a webhook on every publish or failure.

**"LinkedIn posts take one video, or up to 20 images, not both"**
LinkedIn won't mix them. Split it into two posts, or drop the video or the images.

**It worked for two months, then stopped**
The 60-day token ran out. Open Accounts and click Reconnect on LinkedIn.

## Templates and other networks

Ready-made workflows you can import are on the [n8n templates page](/guides/n8n-templates). For
the same thing from a chat instead of a workflow, see
[how to post to LinkedIn from Claude](/guides/post-to-linkedin-from-claude). All networks:
[posting to social media from n8n](/guides/post-to-social-media-from-n8n).
