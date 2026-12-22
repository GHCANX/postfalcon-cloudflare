---
title: "How to Post to Facebook from n8n"
slug: post-to-facebook-from-n8n
description: "Schedule Facebook posts from any n8n workflow with the verified Postfalcon node: connect a Facebook Page, add the node, and map your text and media. What Facebook needs and the errors to watch for."
date: 2026-12-21
author: nathan
tags: ["n8n", "Facebook"]
group: "Post from n8n"
order: 2
heroGradient: ["#1877F2", "#0b3d91"]
---

The Postfalcon node lets any n8n workflow publish or schedule Facebook Page posts: text, links, one or more photos (with alt text), or a video. A typical use: a new row in a spreadsheet, a new product in your shop, or a new blog post becomes a Page post.

You don't need a Facebook developer app or API keys: Postfalcon holds the connection, and n8n
talks to Postfalcon with one token.

## What you need

- **n8n**, Cloud or self-hosted.
- A **Facebook Page** you manage. Facebook only lets apps post to Pages, not to personal profiles, so this is the same for every scheduler.
- **A Postfalcon account.** Postfalcon plans start at $29 a month with a 7-day free trial, no card needed. Bluesky, Mastodon and Telegram are free on any account.

## Step 1: connect Facebook to Postfalcon

1. In Postfalcon, open **Accounts** and click **Connect** on Facebook.
2. Log in with Facebook and tick the Pages you want to post to. Each Page becomes its own account in Postfalcon.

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

- **Account Names or IDs**: pick your Facebook account. Pick several accounts to cross-post,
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

## What Facebook accepts

- Text can be very long (Facebook allows about 63,000 characters), but the first two lines are what people see before "See more".
- Several photos go out as one post with all of them attached. Alt text set for a photo (in the composer or the n8n node) is passed on to Facebook.
- A post with a video goes out as a video post. Facebook doesn't mix a video with photos in one feed post, so attach one video on its own.
- Links in the text get Facebook's normal link preview when there are no photos.

## If something goes wrong

The node returns the post with its status. A post that fails later, at its scheduled time, shows
in red on Postfalcon's calendar with Facebook's error, and you can retry it there. If your
workflow needs to know, Team and Pro plans can send a webhook on every publish or failure.

**My Page isn't listed after connecting**
Facebook only shows Pages you ticked in its login window. Click Connect again and tick the missing Page in Facebook's window. You also need to be an admin of the Page (or have full control in Business Suite).

**Posts started failing after weeks of working**
Changing your Facebook password, removing the app in Facebook's settings, or losing admin rights on the Page cancels the connection. Postfalcon marks the account **Reconnect** and emails you; click it and log in again.

## Templates and other networks

Ready-made workflows you can import are on the [n8n templates page](/guides/n8n-templates). For
the same thing from a chat instead of a workflow, see
[how to post to Facebook from Claude](/guides/post-to-facebook-from-claude). All networks:
[posting to social media from n8n](/guides/post-to-social-media-from-n8n).
