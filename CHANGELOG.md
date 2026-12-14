---
changelogVersion: 1
plugin: "byaiden_runway"
version: "1.2.0"
locale: "en"
translations:
  zh-CN: CHANGELOG.zh-CN.md
---
# Changelog

## [1.2.0]

### Added

- `nano_banana_3` (Nano Banana 3) on `POST /v1/text_to_image` and the OpenAI Images API: every 1K to 8K `ratio` Runway lists, up to 14 reference images, `outputCount` 1 to 4 (`n` on the OpenAI API) and `thinkingLevel`. It reserves 4, 6, 12 or 35 credits per image by size class and settles on the credits Runway reports.
- `happywan` and `happywan_prime` (HappyWan and HappyWan Prime) on text, image and video to video and on `POST /v1/videos`: 2 to 45 seconds, 480p / 720p / 1080p ratios and `auto_*` tiers, `audio`, reference images, videos and audio, first/last keyframes, and `reference` / `edit` / `extend` with an input video. Requests reserve output seconds plus input video seconds at Runway's per-tier rates (45 seconds when an input video is given) and settle on the credits Runway reports.
